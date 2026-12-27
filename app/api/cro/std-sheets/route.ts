import { NextResponse } from "next/server";
import { sessionOrNull } from "@/lib/auth";
import { ANALYSES } from "@/lib/analysis";
import { BUNDLES, bundlePrices, bundleTests } from "@/lib/bundles";
import { catalogItems, newVariant, type CatalogRow } from "@/lib/catalog";
import { loadCatalog, upsertCatalog } from "@/lib/catalog-db";
import { featureError } from "@/lib/plan-usage";
import { addAnalysisPrices, loadAnalyses, saveAnalysis, saveBundle } from "@/lib/std-sheets-db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * 시험 표준의 개별 분석 단가와 묶음 (0061).
 *   PUT {kind: "analysis", key, data}                 분석 하나 저장. 응답 {data}
 *   PUT {kind: "analysis-add", key, data}             견적서에서 넣은 단가를 빈 칸에만 더한다. 응답 {added}
 *   PUT {kind: "bundle", key, data, prices}           묶음 하나 저장. prices [{test, asked, price}] 는 빈 금액으로, 시험 표준에 넣는다. 응답 {data, catalog}
 */
const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });

/** 묶음에서 넣은 빈 금액을 시험 표준에 적는다. 줄이 있으면 그 동물종 금액, 없으면 새 줄 */
function fillPrices(key: string, catalog: CatalogRow[], sheets: Awaited<ReturnType<typeof loadAnalyses>>, raw: unknown): CatalogRow[] {
  const items = new Map(catalogItems().map((x) => [x.key, x]));
  const out = new Map<string, CatalogRow>();
  for (const p of Array.isArray(raw) ? raw.slice(0, 60) : []) {
    const { test, asked, price } = (p && typeof p === "object" ? p : {}) as Record<string, unknown>;
    const t = bundleTests(key).find((x) => x.id === test);
    if (!t || typeof price !== "number" || !Number.isInteger(price) || price <= 0 || price > 99_999_999_999) continue;
    const rows = [...catalog.map((r) => out.get(r.id) ?? r), ...[...out.values()].filter((r) => !catalog.some((c) => c.id === r.id))];
    const at = bundlePrices(t, rows, sheets).find((x) => x.asked === (asked ?? ""));
    const it = items.get(t.itemKey);
    // 이미 금액이 있는 칸은 덮어쓰지 않는다
    if (!at || at.price != null || at.byItem || !it) continue;
    const row = rows.find((r) => r.id === at.rowId);
    const name = at.species === at.asked ? SPECIES_OF[at.asked] ?? at.asked : at.species;
    if (!row) {
      const same = rows.find((r) => r.item_key === t.itemKey && r.available);
      if (same && name) out.set(same.id, { ...same, species: [...same.species, name], cond_prices: [...(same.cond_prices ?? []), { species: name, price }] });
      else { const r = newVariant(it, { source: "manual", species: name ? [name] : [], std_price: price }); out.set(r.id, r); }
    } else if (!name || !row.species.length || row.species[0] === name) out.set(row.id, { ...row, std_price: price });
    else out.set(row.id, { ...row, cond_prices: [...(row.cond_prices ?? []).filter((c) => c.species !== name), { species: name, price }] });
  }
  return [...out.values()];
}
/** 요청서의 동물종 이름 → 시험 표준의 동물종 이름 */
const SPECIES_OF: Record<string, string> = { 랫드: "SD 랫드", 마우스: "ICR 마우스", "개(비글)": "비글", 토끼: "NZW 토끼" };

export async function PUT(req: Request) {
  const s = await sessionOrNull("cro");
  const orgId = s?.profile.cro_org_id;
  if (!s?.org || s.org.status !== "approved" || !orgId) return bad("기관 담당자만 쓸 수 있어요.", 403);
  const fe = featureError(s.org, "tests");
  if (fe) return bad(fe, 403);
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const key = String(b.key ?? "");
  try {
    if (b.kind === "analysis" && ANALYSES[key]) return NextResponse.json({ data: await saveAnalysis(orgId, key, b.data) });
    if (b.kind === "analysis-add" && ANALYSES[key]) return NextResponse.json({ added: await addAnalysisPrices(orgId, key, b.data) });
    if (b.kind === "bundle" && BUNDLES.some((x) => x.key === key)) {
      const [catalog, sheets] = await Promise.all([loadCatalog(orgId), loadAnalyses(orgId)]);
      const rows = fillPrices(key, catalog, sheets, b.prices);
      const saved = rows.length ? await upsertCatalog(orgId, rows) : null;
      if (saved?.error) throw new Error(saved.error);
      return NextResponse.json({ data: await saveBundle(orgId, key, b.data), catalog: saved?.rows ?? catalog });
    }
    return bad("저장할 표준을 찾지 못했어요.");
  } catch (e) {
    console.error("std-sheets", b.kind, e);
    return bad("저장하지 못했어요. 잠시 뒤 다시 시도해 주세요.", 500);
  }
}
