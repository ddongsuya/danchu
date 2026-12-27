import { describe, expect, it } from "vitest";
import { BUNDLES, EMPTY_BUNDLE, bundlePrices, bundleState, bundleTests, cleanBundle } from "@/lib/bundles";
import { bundleCut, cleanDocBundle } from "@/lib/doc-bundle";
import { catalogItems, newVariant, type CatalogRow } from "@/lib/catalog";
import { DEFAULT_VISIBLE, EMPTY_TERMS, blankTest, cleanDocData, docTotals } from "@/lib/quote-doc";

const row = (key: string, p: Partial<CatalogRow>) => newVariant(catalogItems().find((x) => x.key === key)!, p);

describe("시험 묶음", () => {
  it("12개 묶음의 구성이 필요한 시험 찾아보기와 같고 시험 표준 항목으로 모두 이어진다", () => {
    // 2026-12-06 확인 시안의 [전체, 기본] 시험 수
    const want: Record<string, [number, number]> = { 합성의약품: [21, 16], 단클론항체: [9, 6], "재조합 단백질·펩타이드": [8, 5], 항체약물접합체: [8, 6], 백신: [1, 1], 동등생물의약품: [6, 0], 세포치료제: [3, 3], 유전자치료제: [3, 2], 건강기능식품: [9, 8], 화장품: [11, 9], 의료기기: [3, 3], 화학물질: [15, 15] };
    const keys = new Set(catalogItems().map((x) => x.key));
    expect(Object.fromEntries(BUNDLES.map((b) => [b.key, [bundleTests(b.key).length, bundleTests(b.key).filter((t) => t.on).length]]))).toEqual(want);
    const miss = BUNDLES.flatMap((b) => bundleTests(b.key)).filter((t) => !keys.has(t.itemKey) && !t.itemKey.endsWith("::기타"));
    expect(miss).toEqual([]);
  });
  it("동물종마다 기준 금액, 조건별 금액, 빈 금액을 찾는다", () => {
    const t = bundleTests("합성의약품")[0];
    expect(t.species).toEqual(["랫드", "개(비글)"]);
    const r = row(t.itemKey, { species: ["SD 랫드", "비글"], std_price: 100, cond_prices: [{ species: "비글", price: 300 }] });
    expect(bundlePrices(t, [r]).map((p) => [p.species, p.price])).toEqual([["SD 랫드", 100], ["비글", 300]]);
    expect(bundlePrices(t, [{ ...r, cond_prices: [] }]).map((p) => p.price)).toEqual([100, null]);
    expect(bundlePrices(t, []).map((p) => p.price)).toEqual([null, null]);
  });
  it("합계·할인·고정가, 검체당 시험은 따로", () => {
    const [a] = bundleTests("의료기기");
    const cat = bundleTests("의료기기").map((t) => row(t.itemKey, { std_price: 100 }));
    expect(bundleState("의료기기", EMPTY_BUNDLE, cat)).toMatchObject({ tests: 3, empty: 0, sum: 300, total: 300 });
    expect(bundleState("의료기기", { ...EMPTY_BUNDLE, off: [a.id], mode: "rate", rate: 10 }, cat).total).toBe(180);
    expect(bundleState("의료기기", { ...EMPTY_BUNDLE, mode: "fix", fixed: 250 }, cat).total).toBe(250);
    expect(cleanBundle({ mode: "x", rate: 500, off: [1, "a"] })).toEqual({ off: ["a"], add: [], mode: "sum", rate: 100, fixed: null });
  });
  it("견적서 합계에서 묶음 할인을 뺀다. 고정가는 시험이 빠지면 쓰지 않는다", () => {
    const tests = [100, 200, 50].map((price, i) => { const t = blankTest(`t${i}`); return { ...t, uid: `u${i}`, std: { ...t.std, price } }; });
    const d = { tests, visible: DEFAULT_VISIBLE, discount: 10, terms: EMPTY_TERMS, glp: "", bundle: { name: "x", mode: "rate" as const, value: 10, uids: ["u0", "u1"] } };
    expect(docTotals(d)).toMatchObject({ sum: 350, discount: 40, supply: 310 });
    const fix = { ...d, bundle: { ...d.bundle, mode: "fix" as const, value: 250 } };
    expect(docTotals(fix).supply).toBe(350 - 50 - 10);
    expect(docTotals({ ...fix, tests: tests.slice(1) }).supply).toBe(240);
    expect(cleanDocData(JSON.parse(JSON.stringify(d))).bundle).toEqual(d.bundle);
    expect(cleanDocBundle({ mode: "sum" })).toBeNull();
    expect(bundleCut(null, [])).toBe(0);
  });
});
