/**
 * 기관별 견적 설계도 저장 계층 (0057). 모든 쿼리는 service role 로, 기관 id 는 호출부가 세션에서 넘긴다.
 * 받은 규칙은 cleanRule 로 다듬어서만 넣고, 고치기·지우기는 항상 기관 id 를 함께 걸어 다른 기관 규칙을 건드리지 못하게 한다.
 */
import { getSupabaseAdmin } from "./supabase";
import { cleanDo, cleanEvidence, cleanRule, cleanWhen, LIMITS, type BpDo, type BpRule, type BpStatus } from "./blueprint";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Row = {
  id: string; cond: unknown; actions: unknown; mode: string; status: string; origin: string;
  evidence: unknown; note: string; sort: number; usage_ack?: unknown;
};

/** DB 행을 규칙으로. 망가진 행(조건·하는 일이 없음)은 건너뛴다 */
export function ruleFromRow(r: Row): BpRule | null {
  const when = cleanWhen(r.cond);
  const acts = Array.isArray(r.actions) ? r.actions.map(cleanDo).filter((x): x is BpDo => !!x) : [];
  if (!when || acts.length === 0) return null;
  return {
    id: r.id, when, do: acts,
    mode: r.mode === "auto" ? "auto" : "suggest",
    status: r.status === "on" || r.status === "off" ? r.status : "draft",
    origin: r.origin === "ai" || r.origin === "learned" ? r.origin : "manual",
    evidence: cleanEvidence(r.evidence),
    note: r.note ?? "", sort: r.sort ?? 0,
    usageAck: ackOf(r.usage_ack),
  };
}

/** "그대로 두기" 기록 { seen } (0059). 망가졌으면 없는 것으로 */
function ackOf(v: unknown): { seen: number } | null {
  const n = v && typeof v === "object" && !Array.isArray(v) ? (v as { seen?: unknown }).seen : null;
  return typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= 100_000 ? { seen: n } : null;
}

/** 기관의 규칙. onlyOn 이면 견적서에 쓰는 켜진 규칙만 */
export async function listRules(orgId: string, opts: { onlyOn?: boolean } = {}): Promise<BpRule[]> {
  const sb = getSupabaseAdmin();
  if (!sb) return [];
  let q = sb.from("cro_blueprint_rules").select("id, cond, actions, mode, status, origin, evidence, note, sort, usage_ack").eq("org_id", orgId);
  if (opts.onlyOn) q = q.eq("status", "on");
  const { data, error } = await q.order("sort").order("created_at").limit(LIMITS.rules);
  if (error) throw new Error(`설계도 규칙을 불러오지 못했어요: ${error.message}`);
  return ((data ?? []) as Row[]).map(ruleFromRow).filter((x): x is BpRule => !!x);
}

export type SaveResult = { ok: true; id: string } | { ok: false; code: "invalid" | "limit" | "not_found" | "error"; message: string };

/** 규칙 하나를 넣거나 고친다. id 가 있으면 그 기관의 규칙만 고친다 */
export async function saveRule(orgId: string, input: unknown, userId: string | null): Promise<SaveResult> {
  const r = cleanRule(input);
  if (!r) return { ok: false, code: "invalid", message: "조건(시험)과 하는 일을 하나 이상 적어 주세요" };
  const sb = getSupabaseAdmin();
  if (!sb) return { ok: false, code: "error", message: "저장소에 연결하지 못했어요" };
  const body = {
    cond: r.when, actions: r.do, mode: r.mode, status: r.status, origin: r.origin,
    evidence: r.evidence ?? null, note: r.note ?? "", sort: r.sort ?? 0, updated_at: new Date().toISOString(),
  };
  if (r.id) {
    // 고치면 조건이 바뀌었을 수 있어 "그대로 두기"를 비운다
    const { data, error } = await sb.from("cro_blueprint_rules").update({ ...body, usage_ack: null }).eq("org_id", orgId).eq("id", r.id).select("id").maybeSingle();
    if (error) return { ok: false, code: "error", message: error.message };
    if (!data) return { ok: false, code: "not_found", message: "규칙을 찾지 못했어요" };
    return { ok: true, id: data.id };
  }
  const { count, error: cErr } = await sb.from("cro_blueprint_rules").select("id", { count: "exact", head: true }).eq("org_id", orgId);
  if (cErr) return { ok: false, code: "error", message: cErr.message };
  if ((count ?? 0) >= LIMITS.rules) return { ok: false, code: "limit", message: `규칙은 기관마다 ${LIMITS.rules}개까지 둘 수 있어요` };
  const { data, error } = await sb.from("cro_blueprint_rules").insert({ ...body, org_id: orgId, created_by: userId }).select("id").single();
  if (error || !data) return { ok: false, code: "error", message: error?.message ?? "저장하지 못했어요" };
  return { ok: true, id: data.id };
}

/** 켜기·끄기·초안으로 되돌리기 */
export async function setRuleStatus(orgId: string, id: string, status: BpStatus): Promise<boolean> {
  if (!UUID.test(id) || !["draft", "on", "off"].includes(status)) return false;
  const sb = getSupabaseAdmin();
  if (!sb) return false;
  const { data, error } = await sb.from("cro_blueprint_rules").update({ status, usage_ack: null, updated_at: new Date().toISOString() })
    .eq("org_id", orgId).eq("id", id).select("id").maybeSingle();
  return !error && !!data;
}

/** "그대로 두기": 지금 센 맞는 견적 수를 남긴다. 켜진 규칙만 */
export async function setRuleAck(orgId: string, id: string, seen: number): Promise<boolean> {
  if (!UUID.test(id) || !Number.isInteger(seen) || seen < 0) return false;
  const sb = getSupabaseAdmin();
  if (!sb) return false;
  const { data, error } = await sb.from("cro_blueprint_rules").update({ usage_ack: { seen }, updated_at: new Date().toISOString() })
    .eq("org_id", orgId).eq("id", id).eq("status", "on").select("id").maybeSingle();
  return !error && !!data;
}

export async function deleteRule(orgId: string, id: string): Promise<boolean> {
  if (!UUID.test(id)) return false;
  const sb = getSupabaseAdmin();
  if (!sb) return false;
  const { data, error } = await sb.from("cro_blueprint_rules").delete().eq("org_id", orgId).eq("id", id).select("id").maybeSingle();
  return !error && !!data;
}
