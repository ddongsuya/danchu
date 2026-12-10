import { getSupabaseAdmin } from "./supabase";
import { catalogItems, designSummary, variantLabel, type CatalogRow } from "./catalog";
import type { PriceComponent, QuoteClass } from "./quote-calc";
import { QUOTE_CLASSES, type Endpoint, type StudyPatch, type StudyQuote } from "./quote-studies";

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);

function parts(v: unknown): PriceComponent[] {
  if (!Array.isArray(v)) return [];
  return (v as unknown[])
    .map((p) => (p && typeof p === "object" ? (p as Record<string, unknown>) : null))
    .filter((p): p is Record<string, unknown> => !!p && typeof p.label === "string" && typeof p.amount === "number")
    .map((p, i) => ({ key: typeof p.key === "string" && p.key ? p.key : `p${i + 1}`, label: String(p.label), amount: Number(p.amount) }));
}

function endpoints(v: unknown): Endpoint[] {
  if (!Array.isArray(v)) return [];
  return (v as unknown[])
    .map((e) => (e && typeof e === "object" ? (e as Record<string, unknown>) : null))
    .filter((e): e is Record<string, unknown> => !!e && typeof e.label === "string")
    .map((e, i) => ({ key: typeof e.key === "string" && e.key ? e.key : `e${i + 1}`, label: String(e.label), on: e.on !== false }));
}

/** DB 행 → 화면 모양 */
export function studyFromDb(r: Record<string, unknown>): StudyQuote {
  const row = {
    species: Array.isArray(r.species) ? (r.species as string[]) : [],
    route: (r.route as string | null) ?? null,
    method: (r.method as string | null) ?? null,
    groups_ctrl: num(r.groups_ctrl), groups_test: num(r.groups_test), per_sex: num(r.per_sex),
    recovery_weeks: num(r.recovery_weeks), recovery_per_sex: num(r.recovery_per_sex),
    dosing: (r.dosing as string | null) ?? null,
  } satisfies Partial<CatalogRow>;
  const qc = r.quote_class as string | null;
  return {
    id: String(r.id),
    item_key: String(r.item_key),
    category: String(r.category),
    item: String(r.item),
    variant: variantLabel(row),
    design: designSummary(row),
    weeks: num(r.weeks),
    available: r.available !== false,
    quote_class: qc && QUOTE_CLASSES.includes(qc as QuoteClass) ? (qc as QuoteClass) : null,
    std_price: num(r.std_price),
    std_price_glp: r.std_price_glp !== false,
    nonglp_price: num(r.nonglp_price),
    price_parts: parts(r.price_parts),
    endpoints: endpoints(r.endpoints),
    detail: (r.detail as string | null) ?? null,
  };
}

/** 기관의 표준 시험 목록 (카탈로그 조합 전체, 항목 순) */
export async function loadStudies(orgId: string): Promise<StudyQuote[]> {
  const sb = getSupabaseAdmin();
  if (!sb) return [];
  const { data } = await sb.from("cro_catalog").select("*").eq("org_id", orgId).order("sort").order("created_at");
  const order = new Map(catalogItems().map((it, i) => [it.key, i]));
  return ((data ?? []) as Record<string, unknown>[])
    .sort((a, b) => (order.get(String(a.item_key)) ?? 9999) - (order.get(String(b.item_key)) ?? 9999))
    .map(studyFromDb);
}

/** 한 조합의 견적용 칸만 저장. 다른 기관의 행이면 아무것도 바꾸지 않고 null */
export async function saveStudy(orgId: string, id: string, patch: StudyPatch): Promise<{ study: StudyQuote | null; error?: string }> {
  const sb = getSupabaseAdmin();
  if (!sb) return { study: null, error: "저장소 미설정" };
  const { data, error } = await sb
    .from("cro_catalog")
    .update({
      quote_class: patch.quote_class,
      std_price: patch.std_price,
      std_price_glp: patch.std_price_glp,
      nonglp_price: patch.nonglp_price,
      price_parts: patch.price_parts,
      endpoints: patch.endpoints,
      detail: patch.detail,
    })
    .eq("id", id)
    .eq("org_id", orgId)
    .select("*")
    .maybeSingle();
  if (error) {
    console.error("cro_catalog quote save", error);
    return { study: null, error: "저장하지 못했습니다." };
  }
  return { study: data ? studyFromDb(data as Record<string, unknown>) : null };
}
