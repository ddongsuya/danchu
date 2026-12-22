/**
 * 기관이 정한 개별 분석 단가와 시험 묶음 읽기·쓰기 (0061 cro_std_sheets). 서버(service role)만 부른다.
 * 기관 확인은 부르는 쪽이 세션으로 한다.
 */
import { ANALYSES, catalogKeysOf, cleanAnaSheet, type AnaSheet } from "./analysis";
import { BUNDLES, cleanBundle, type BundleSet } from "./bundles";
import { catalogItems, newVariant, type CatalogRow } from "./catalog";
import { loadCatalog, upsertCatalog } from "./catalog-db";
import { getSupabaseAdmin } from "./supabase";

async function load(orgId: string, kind: "analysis" | "bundle"): Promise<{ key: string; data: unknown }[]> {
  const sb = getSupabaseAdmin();
  if (!sb) return [];
  const { data, error } = await sb.from("cro_std_sheets").select("key, data").eq("org_id", orgId).eq("kind", kind);
  if (error) throw error;
  return data ?? [];
}
export async function loadAnalyses(orgId: string): Promise<Record<string, AnaSheet>> {
  return Object.fromEntries((await load(orgId, "analysis")).flatMap((r) => (ANALYSES[r.key] ? [[r.key, cleanAnaSheet(r.key, r.data)]] : [])));
}
export async function loadBundles(orgId: string): Promise<Record<string, BundleSet>> {
  return Object.fromEntries((await load(orgId, "bundle")).flatMap((r) => (BUNDLES.some((b) => b.key === r.key) ? [[r.key, cleanBundle(r.data)]] : [])));
}

async function save(orgId: string, kind: "analysis" | "bundle", key: string, data: object): Promise<void> {
  const sb = getSupabaseAdmin();
  if (!sb) throw new Error("no storage");
  const { error } = await sb.from("cro_std_sheets").upsert({ org_id: orgId, kind, key, data: data as Record<string, unknown> }, { onConflict: "org_id,kind,key" });
  if (error) throw error;
}

/** 분석 단가를 저장하고, 요청과 맞출 시험 표준 줄이 없으면 만든다. 조제물 함량·균질성·안정성은 검체당 금액을 시험 표준에도 맞춘다 */
export async function saveAnalysis(orgId: string, key: string, raw: unknown): Promise<AnaSheet> {
  const sheet = cleanAnaSheet(key, raw);
  await save(orgId, "analysis", key, sheet);
  const need = catalogKeysOf(key, sheet);
  if (!need.length) return sheet;
  const rows = await loadCatalog(orgId), items = new Map(catalogItems().map((x) => [x.key, x]));
  const send: CatalogRow[] = [];
  for (const { itemKey, price } of need) {
    const have = rows.filter((r) => r.item_key === itemKey), it = items.get(itemKey);
    if (!it) continue;
    if (!have.length) send.push(newVariant(it, { source: "manual", ...(price != null ? { unit: "per_sample", std_price: price } : {}) }));
    else if (price != null && have.some((r) => r.std_price !== price)) send.push(...have.map((r) => ({ ...r, unit: "per_sample" as const, std_price: price, ...(r.kd?.other ? { kd: { ...r.kd, other: { ...r.kd.other, perSample: price } } } : {}) })));
  }
  if (send.length) { const r = await upsertCatalog(orgId, send); if (r.error) throw new Error(r.error); }
  return sheet;
}
export async function saveBundle(orgId: string, key: string, raw: unknown): Promise<BundleSet> {
  const b = cleanBundle(raw);
  await save(orgId, "bundle", key, b);
  return b;
}
