import { getSupabaseAdmin } from "./supabase";
import type { QuoteClass } from "./quote-calc";
import { QUOTE_CLASSES } from "./quote-studies";
import { COST_PARTS, DEFAULT_RULE, type CostPart, type PriceRow, type RuleForm } from "./quote-pricing";

const n = (v: unknown, d: number) => {
  const x = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
  return Number.isFinite(x) ? x : d;
};

/** DB 행 → 단가표 한 줄. 분류가 틀린 행은 버린다 */
export function priceRowFromDb(r: Record<string, unknown>): PriceRow | null {
  const cls = r.quote_class as QuoteClass;
  if (!QUOTE_CLASSES.includes(cls)) return null;
  const cp = r.cost_part as CostPart | null;
  return {
    id: String(r.id),
    quote_class: cls,
    key: String(r.key),
    label: String(r.label ?? ""),
    unit: String(r.unit ?? ""),
    amount: n(r.amount, 0),
    cost_part: cp && COST_PARTS.some((p) => p.key === cp) ? cp : null,
    note: (r.note as string | null) ?? null,
  };
}

/** DB 행 → 계산 규칙. 행이 없으면 기본값 */
export function ruleFromDb(r: Record<string, unknown> | null | undefined): RuleForm {
  if (!r) return { ...DEFAULT_RULE, adjust: {} };
  const method = r.nonglp_method;
  const adjust: Partial<Record<QuoteClass, number>> = {};
  if (r.adjust && typeof r.adjust === "object") {
    for (const [k, v] of Object.entries(r.adjust as Record<string, unknown>)) {
      if (QUOTE_CLASSES.includes(k as QuoteClass) && Number.isFinite(Number(v)) && Number(v) !== 0) adjust[k as QuoteClass] = Number(v);
    }
  }
  return {
    nonglp_method: method === "items" || method === "separate" ? method : "rate",
    nonglp_rate: n(r.nonglp_rate, 0),
    nonglp_deduct_keys: Array.isArray(r.nonglp_deduct_keys) ? (r.nonglp_deduct_keys as unknown[]).filter((x): x is string => typeof x === "string") : [],
    adjust,
    discount_limit: n(r.discount_limit, 0),
    round_unit: Math.max(1, Math.round(n(r.round_unit, 1))),
    round_mode: r.round_mode === "round" || r.round_mode === "ceil" ? r.round_mode : "floor",
    round_at: r.round_at === "line" ? "line" : "total",
    vat_rate: n(r.vat_rate, 0.1),
    pay_terms: typeof r.pay_terms === "string" && r.pay_terms ? r.pay_terms : null,
    valid_days: r.valid_days == null ? null : Math.round(n(r.valid_days, 0)) || null,
  };
}

export async function loadPriceTable(orgId: string): Promise<PriceRow[]> {
  const sb = getSupabaseAdmin();
  if (!sb) return [];
  const { data } = await sb.from("cro_price_table").select("*").eq("org_id", orgId).order("quote_class").order("sort").order("created_at");
  return ((data ?? []) as Record<string, unknown>[]).map(priceRowFromDb).filter((r): r is PriceRow => !!r);
}

export async function loadRule(orgId: string): Promise<RuleForm> {
  const sb = getSupabaseAdmin();
  if (!sb) return ruleFromDb(null);
  const { data } = await sb.from("cro_pricing_rules").select("*").eq("org_id", orgId).maybeSingle();
  return ruleFromDb(data as Record<string, unknown> | null);
}

/**
 * 단가표 통째 저장: 보낸 줄은 키로 덮어쓰고(새 줄은 추가), 보내지 않은 이 기관의 줄은 지운다.
 * 다른 기관의 행은 org_id 조건으로 건드리지 않는다.
 */
export async function savePriceTable(orgId: string, rows: PriceRow[]): Promise<{ table: PriceRow[]; error?: string }> {
  const sb = getSupabaseAdmin();
  if (!sb) return { table: [], error: "저장소 미설정" };
  const payload = rows.map((r, i) => ({
    org_id: orgId,
    quote_class: r.quote_class,
    key: r.key,
    label: r.label,
    unit: r.unit,
    amount: r.amount ?? 0,
    cost_part: r.cost_part,
    note: r.note,
    sort: i,
  }));
  if (payload.length) {
    const { error } = await sb.from("cro_price_table").upsert(payload, { onConflict: "org_id,key" });
    if (error) {
      console.error("cro_price_table save", error);
      return { table: [], error: "단가표를 저장하지 못했습니다." };
    }
  }
  const keep = rows.map((r) => r.key);
  let del = sb.from("cro_price_table").delete().eq("org_id", orgId);
  if (keep.length) del = del.not("key", "in", `(${keep.map((k) => `"${k.replace(/"/g, "")}"`).join(",")})`);
  const { error: delErr } = await del;
  if (delErr) console.error("cro_price_table prune", delErr);
  return { table: await loadPriceTable(orgId) };
}

export async function saveRule(orgId: string, rule: RuleForm): Promise<{ rule: RuleForm; error?: string }> {
  const sb = getSupabaseAdmin();
  if (!sb) return { rule, error: "저장소 미설정" };
  const { data, error } = await sb
    .from("cro_pricing_rules")
    .upsert({ org_id: orgId, ...rule, updated_at: new Date().toISOString() }, { onConflict: "org_id" })
    .select("*")
    .maybeSingle();
  if (error) {
    console.error("cro_pricing_rules save", error);
    return { rule, error: "계산 규칙을 저장하지 못했습니다." };
  }
  return { rule: ruleFromDb(data as Record<string, unknown> | null) };
}

