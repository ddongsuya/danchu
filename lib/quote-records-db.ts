/**
 * 견적 이력 저장 계층 (0058, lib/quote-records). 모든 쿼리는 service role 로, 기관 id 는 호출부가 세션에서 넘긴다.
 *
 * - 올린 과거 견적서는 기록(cro_quote_records)으로만 남긴다. 원본 파일은 받지도 두지도 않는다 (에이전트가 읽고 버린다).
 * - 단추에서 보낸 견적서(cro_quote_docs.sent_at 있음)는 따로 담지 않고, 다시 셀 때마다 기록으로 바꿔 센다.
 *   그래서 견적서를 지우면 이력에서도 빠진다.
 * - 다시 세기(refreshDrafts): 아직 확인하지 않은 AI·쌓인 초안을 지우고 새로 센 초안으로 바꾼다.
 *   기관이 켜거나 끈 규칙, 직접 만든 규칙은 건드리지 않는다. 같은 규칙·버린 초안은 다시 내지 않는다.
 */
import { getSupabaseAdmin } from "./supabase";
import { LIMITS, type BpRule } from "./blueprint";
import { listRules, setRuleAck } from "./blueprint-db";
import { loadCatalog } from "./catalog-db";
import { cleanRecord, cleanRecTest, draftFingerprint, memoryTarget, mine, recentRecords, recordFromDoc, REC_LIMITS, ruleUsage, similarQuotes, type MineResult, type QuoteRecord, type RecTest, type RuleUsage, type TestMemory } from "./quote-records";
import { todayKst } from "./crm-shape";
import type { DocTest } from "./quote-doc";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type RecordRow = { id: string; label: string; quotedOn: string | null; tests: number; via: "web" | "agent"; createdAt: string };
export type RecordSummary = { upload: RecordRow[]; danchu: number };

/** 이 기관이 견적서에 적어 온 의뢰사 이름 (기록 이름에서 가릴 때 쓴다) */
async function knownClients(orgId: string): Promise<string[]> {
  const sb = getSupabaseAdmin();
  if (!sb) return [];
  const { data } = await sb.from("cro_quote_docs").select("client").eq("org_id", orgId).limit(500);
  return [...new Set(((data ?? []) as { client: string | null }[]).map((r) => (r.client ?? "").trim()).filter((c) => c.length >= 2))];
}

/** 올린 기록 (최근 견적 먼저) */
async function uploadRecords(orgId: string): Promise<(QuoteRecord & { id: string; via: "web" | "agent"; createdAt: string })[]> {
  const sb = getSupabaseAdmin();
  if (!sb) return [];
  const { data, error } = await sb.from("cro_quote_records").select("id, label, quoted_on, tests, via, created_at").eq("org_id", orgId)
    .order("quoted_on", { ascending: false, nullsFirst: false }).order("created_at", { ascending: false }).limit(REC_LIMITS.records);
  if (error) throw new Error(`견적 이력을 불러오지 못했어요: ${error.message}`);
  return (data ?? []).map((r) => ({
    id: r.id, source: "upload" as const, label: r.label, quotedOn: r.quoted_on, via: r.via === "agent" ? "agent" as const : "web" as const, createdAt: r.created_at,
    tests: (Array.isArray(r.tests) ? r.tests : []).map(cleanRecTest).filter((x): x is RecTest => !!x),
  })).filter((r) => r.tests.length > 0);
}

/** 단추에서 보낸 견적서를 기록으로 (최근 300건) */
async function danchuRecords(orgId: string): Promise<QuoteRecord[]> {
  const sb = getSupabaseAdmin();
  if (!sb) return [];
  const { data, error } = await sb.from("cro_quote_docs").select("doc_no, issued_on, data").eq("org_id", orgId).not("sent_at", "is", null)
    .order("issued_on", { ascending: false }).limit(300);
  if (error) throw new Error(`보낸 견적서를 불러오지 못했어요: ${error.message}`);
  const out: QuoteRecord[] = [];
  for (const r of data ?? []) {
    const tests = (r.data as { tests?: unknown } | null)?.tests;
    if (!Array.isArray(tests)) continue;
    const rec = recordFromDoc(r.doc_no ?? "", r.issued_on ?? null, tests as DocTest[]);
    if (rec) out.push(rec);
  }
  return out;
}

export async function recordSummary(orgId: string): Promise<RecordSummary> {
  const [up, dc] = await Promise.all([uploadRecords(orgId), danchuRecords(orgId)]);
  return {
    upload: up.map((r) => ({ id: r.id, label: r.label, quotedOn: r.quotedOn, tests: r.tests.length, via: r.via, createdAt: r.createdAt })),
    danchu: dc.length,
  };
}

/** 기록 묶음을 다듬는다 (저장하지 않는다). 다듬지 못한 수도 돌려준다 */
export async function prepareRecords(orgId: string, raw: unknown): Promise<{ records: QuoteRecord[]; skipped: number }> {
  const list = Array.isArray(raw) ? raw.slice(0, 100) : [];
  const clients = await knownClients(orgId);
  const records = list.map((v) => cleanRecord(v, clients)).filter((x): x is QuoteRecord => !!x);
  return { records, skipped: list.length - records.length };
}

async function mineFor(orgId: string, extra: QuoteRecord[] = []): Promise<{ result: MineResult; rules: BpRule[] }> {
  const sb = getSupabaseAdmin();
  const [up, dc, rules, catalog, dis] = await Promise.all([
    uploadRecords(orgId), danchuRecords(orgId), listRules(orgId), loadCatalog(orgId).catch(() => []),
    sb ? sb.from("cro_blueprint_dismissed").select("fp").eq("org_id", orgId).limit(2000) : Promise.resolve({ data: [] as { fp: string }[] }),
  ]);
  const standard = new Map<string, string[]>();
  for (const c of catalog) standard.set(c.item_key, [...(standard.get(c.item_key) ?? []), ...c.includes]);
  // 아직 확인하지 않은 AI·쌓인 초안은 새로 센 초안으로 바뀌므로 견주는 대상에서 뺀다
  const existing = rules.filter((r) => !(r.status === "draft" && r.origin !== "manual"));
  const result = mine([...extra, ...up, ...dc], { standard, existing, dismissed: new Set((dis.data ?? []).map((d) => d.fp)) });
  return { result, rules };
}

/** 미리보기: 받은 기록을 더하면 어떤 초안이 나오는지 (저장하지 않는다) */
export async function previewDrafts(orgId: string, records: QuoteRecord[]): Promise<MineResult> {
  return (await mineFor(orgId, records)).result;
}

export type RefreshResult = MineResult & { saved: number };

/** 다시 세어 초안을 바꾼다 */
export async function refreshDrafts(orgId: string, userId: string | null): Promise<RefreshResult> {
  const sb = getSupabaseAdmin();
  if (!sb) throw new Error("저장소에 연결하지 못했어요");
  const { result, rules } = await mineFor(orgId);
  const { error: dErr } = await sb.from("cro_blueprint_rules").delete().eq("org_id", orgId).eq("status", "draft").in("origin", ["ai", "learned"]);
  if (dErr) throw new Error(`초안을 바꾸지 못했어요: ${dErr.message}`);
  const kept = rules.filter((r) => !(r.status === "draft" && r.origin !== "manual")).length;
  const room = Math.max(0, LIMITS.rules - kept);
  const rows = result.drafts.slice(0, room).map((d) => ({
    org_id: orgId, cond: d.when, actions: d.do, mode: d.mode, status: d.status, origin: d.origin,
    evidence: d.evidence ?? null, note: d.note ?? "", sort: d.sort ?? 0, created_by: userId,
  }));
  if (rows.length) {
    const { error } = await sb.from("cro_blueprint_rules").insert(rows as never);
    if (error) throw new Error(`초안을 넣지 못했어요: ${error.message}`);
  }
  return { ...result, saved: rows.length };
}

/** 기록을 저장하고 다시 센다 */
export async function addRecords(orgId: string, records: QuoteRecord[], via: "web" | "agent", userId: string | null): Promise<{ ok: true; added: number; refresh: RefreshResult } | { ok: false; code: "limit" | "error"; message: string }> {
  const sb = getSupabaseAdmin();
  if (!sb) return { ok: false, code: "error", message: "저장소에 연결하지 못했어요" };
  const { count, error: cErr } = await sb.from("cro_quote_records").select("id", { count: "exact", head: true }).eq("org_id", orgId);
  if (cErr) return { ok: false, code: "error", message: cErr.message };
  if ((count ?? 0) + records.length > REC_LIMITS.records) return { ok: false, code: "limit", message: `견적 이력은 기관마다 ${REC_LIMITS.records}건까지 둘 수 있어요` };
  if (records.length) {
    const { error } = await sb.from("cro_quote_records").insert(records.map((r) => ({
      org_id: orgId, label: r.label, quoted_on: r.quotedOn, tests: r.tests, via, created_by: userId,
    })) as never);
    if (error) return { ok: false, code: "error", message: error.message };
  }
  try {
    return { ok: true, added: records.length, refresh: await refreshDrafts(orgId, userId) };
  } catch (e) {
    return { ok: false, code: "error", message: e instanceof Error ? e.message : "다시 세지 못했어요" };
  }
}

/** 올린 기록 하나, 또는 모두 지우고 다시 센다 */
export async function deleteRecords(orgId: string, id: string | "all", userId: string | null): Promise<RefreshResult | null> {
  const sb = getSupabaseAdmin();
  if (!sb) return null;
  let q = sb.from("cro_quote_records").delete().eq("org_id", orgId);
  if (id !== "all") {
    if (!UUID.test(id)) return null;
    q = q.eq("id", id);
  }
  const { error } = await q;
  if (error) return null;
  return refreshDrafts(orgId, userId);
}

/** AI·쌓인 초안을 버릴 때: 지문을 남겨 다시 세어도 같은 초안을 내지 않는다 */
export async function rememberDismissed(orgId: string, rule: Pick<BpRule, "when" | "do">): Promise<void> {
  const sb = getSupabaseAdmin();
  if (!sb) return;
  const rows = rule.do.map((a) => ({ org_id: orgId, fp: draftFingerprint(rule.when, a).slice(0, 2000) }));
  if (rows.length) await sb.from("cro_blueprint_dismissed").upsert(rows, { onConflict: "org_id,fp", ignoreDuplicates: true });
}

/** 켜진 규칙마다 최근 견적에서 쓰였는지 (5번). 저장하지 않고 그때그때 센다 */
export async function usageFor(orgId: string, rules?: BpRule[]): Promise<Record<string, RuleUsage>> {
  const [up, dc, rs] = await Promise.all([uploadRecords(orgId), danchuRecords(orgId), rules ? Promise.resolve(rules) : listRules(orgId)]);
  return ruleUsage(rs, [...up, ...dc], todayKst());
}

/** "그대로 두기": 지금 센 맞는 견적 수를 남겨 5건 더 쌓일 때까지 다시 묻지 않는다 */
export async function keepRule(orgId: string, id: string): Promise<boolean> {
  const rules = await listRules(orgId);
  const u = (await usageFor(orgId, rules))[id];
  if (!u) return false;
  return setRuleAck(orgId, id, u.seen);
}

/** 견적서를 보냈다고 표시하거나 지운 뒤: 다시 센다. 설계도를 쓸 수 없는 기관이나 표가 없으면 조용히 넘어간다 */
export async function recountAfterSend(orgId: string, userId: string | null): Promise<void> {
  try {
    await refreshDrafts(orgId, userId);
  } catch {
    // 보낸 표시는 이미 저장됐다. 다시 세기는 설계도 화면의 "다시 세기"로도 할 수 있다
  }
}

// ───────────── 기관 전용 AI 기억 (6번, 0060) ─────────────

/**
 * "AI 기억 쓰기" 스위치 (cro_quote_style.memory_on, 기본 켜짐). 0060 전이거나 행이 없으면 켜진 것으로 본다.
 * 꺼 두면 견적서 편집 화면과 견적 에이전트가 지난 견적 기록을 보지 않는다. 설계도 규칙과 기록 저장은 그대로다.
 */
export async function memoryOn(orgId: string): Promise<boolean> {
  const sb = getSupabaseAdmin();
  if (!sb) return false;
  const { data, error } = await sb.from("cro_quote_style").select("memory_on").eq("org_id", orgId).maybeSingle();
  if (error || !data) return true;
  return (data as { memory_on?: boolean | null }).memory_on !== false;
}

export async function setMemoryOn(orgId: string, on: boolean): Promise<boolean> {
  const sb = getSupabaseAdmin();
  if (!sb) return false;
  const { error } = await sb.from("cro_quote_style").upsert({ org_id: orgId, memory_on: on, updated_at: new Date().toISOString() }, { onConflict: "org_id" });
  if (error) console.error("cro_quote_style memory_on", error);
  return !error;
}

/** 이 기관의 견적 기록 (올린 것 + 단추에서 보낸 것). exclude 는 지금 고치는 견적서 번호 (자기 자신은 빼고 본다) */
async function orgRecords(orgId: string, exclude?: string): Promise<QuoteRecord[]> {
  const [up, dc] = await Promise.all([uploadRecords(orgId), danchuRecords(orgId)]);
  return [...up, ...dc.filter((r) => !exclude || r.label !== exclude)];
}

/** 견적서 편집 화면에 보낼 기록 (최근 200건). 스위치가 꺼져 있으면 null */
export async function memoryRecords(orgId: string, exclude?: string): Promise<QuoteRecord[] | null> {
  if (!(await memoryOn(orgId))) return null;
  return recentRecords(await orgRecords(orgId, exclude));
}

export type MemoryAnswer = { on: false } | { on: true; records: number; tests: ({ itemKey: string; item: string } & TestMemory)[] };

/** 견적 에이전트용: 시험마다 비슷한 지난 견적과 더한 것의 횟수 */
export async function memoryFor(orgId: string, tests: readonly DocTest[], exclude?: string): Promise<MemoryAnswer> {
  if (!(await memoryOn(orgId))) return { on: false };
  const recs = await orgRecords(orgId, exclude);
  const today = todayKst();
  return {
    on: true,
    records: recs.length,
    tests: tests.slice(0, REC_LIMITS.tests).map((t) => ({ itemKey: t.itemKey, item: t.item, ...similarQuotes(recs, memoryTarget(t), today) })),
  };
}
