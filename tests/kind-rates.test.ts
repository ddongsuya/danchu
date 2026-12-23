import { describe, expect, it } from "vitest";
import { catalogItems, itemKey, newVariant, type CatalogRow } from "@/lib/catalog";
import { anaDiff, anaSlots, anaStd, anaTotal, emptySheet, type AnaUse } from "@/lib/analysis";
import { pkAnimals, pkDraws, pkSamples, type PkDesign } from "@/lib/kind-design";
import { cleanDocData, docChanges, kindRows, rateGaps, setRateAdd, testFromCatalog, testLines, type DocTest, type Rate } from "@/lib/quote-doc";

const items = new Map(catalogItems().map((it) => [it.key, it]));
const row = (cat: string, item: string, p: Partial<CatalogRow>) => ({ ...newVariant(items.get(itemKey(cat, item))!), ...p }) as CatalogRow;
const design: PkDesign = {
  types: ["단회 PK"], groups: [{ id: "a", label: "정맥군", route: "정맥", dose: "1 mg/kg", n: 6 }, { id: "b", label: "경구군", route: "경구", dose: "10 mg/kg", n: 6 }],
  times: ["5분", "15분", "30분", "1시간", "2시간", "4시간", "8시간", "24시간"], matrix: ["혈장"], method: "have", params: [], animal: 9_000_000, perSample: 80_000, dev: null, report: 2_500_000,
};
const rate = (kind: "animal" | "group" | "draw", unit: string, add: number | null, deduct: number | null = null): Rate => ({ id: kind, kind, label: kind, unit, add, deduct, shown: kind });
const RATES = [rate("animal", "마리", 200_000, 150_000), rate("group", "군", 3_000_000), rate("draw", "마리·회", 15_000)];
const pkRow = row("PK/TK/ADME·생체시료분석", "PK(약물동태)", { unit: "per_sample", std_price: 80_000, species: ["SD 랫드"], kd: { pk: design } });
const withPk = (t: DocTest, p: Partial<PkDesign>): DocTest => ({ ...t, kd: { pk: { ...design, ...p } } });

describe("채혈 방식별 동물·채혈·검체 수", () => {
  const g = [{ ...design.groups[0], n: 6 }];
  const of = (p: Partial<PkDesign>) => { const d = { ...design, groups: g, ...p }; return [pkAnimals(d), pkSamples(d)]; };
  it("연속 6/48, 교차(시점당 3) 6/24, 시점별 희생 48/48", () => {
    expect(of({ collect: "serial" })).toEqual([6, 48]);
    expect(of({ collect: "sparse", perPoint: 3 })).toEqual([6, 24]);
    expect(of({ collect: "terminal" })).toEqual([48, 48]);
  });
  it("뇨·분변은 구간 수로 센다", () => {
    expect(of({ matrix: ["혈장", "뇨"], excreta: 4 })[1]).toBe(48 + 6 * 4);
    expect(pkDraws([6], { ...design })).toBe(48);
  });
});

describe("약동학 추가·차감 단가", () => {
  const t = testFromCatalog(pkRow, RATES);
  it("표준 그대로면 표준가", () => {
    expect(testLines(t)).toMatchObject({ total: 9_000_000 + 2_500_000 + 96 * 80_000, lines: [] });
  });
  it("군·동물·채혈·검체가 겹치지 않게 계산된다", () => {
    const cur = withPk(t, { groups: [...design.groups, { id: "c", label: "경구 고용량군", route: "경구", dose: "30 mg/kg", n: 6 }], times: [...design.times, "48시간"] });
    const l = testLines(cur);
    expect(l.lines.map((x) => [x.kind, x.amount])).toEqual([["group", 3_000_000], ["draw", 18 * 15_000], ["sample", (162 - 96) * 80_000]]);
    expect(rateGaps(cur)).toEqual([]);
    expect(kindRows(cur)!.reduce((a, r) => a + r.amount, 0)).toBe(l.total);
  });
  it("차감은 차감 단가로, 없으면 추가 단가로", () => {
    const l = testLines(withPk(t, { groups: design.groups.map((g) => ({ ...g, n: 4 })) }));
    expect(l.lines[0]).toMatchObject({ kind: "animal", amount: -4 * 150_000, was: "12마리", now: "8마리" });
  });
  it("단가가 비면 0원이 아니라 미정으로 남고, 넣으면 풀린다", () => {
    const cur = withPk(testFromCatalog(pkRow, []), { times: design.times.slice(0, 7) });
    expect(rateGaps(cur).map((x) => x.gap.rateId)).toEqual(["draw"]);
    expect(rateGaps(setRateAdd(cur, "draw", "회", 10_000))).toEqual([]);
    expect(rateGaps(setRateAdd(cur, "draw", "회", 0))).toEqual([]);
  });
  it("저장하고 불러와도 채혈 방식과 단가가 남는다", () => {
    const cur = withPk(t, { collect: "sparse", perPoint: 3 });
    const back = cleanDocData(JSON.parse(JSON.stringify({ tests: [cur] }))).tests[0];
    expect(back.kd?.pk).toMatchObject({ collect: "sparse", perPoint: 3 });
    expect(testLines(back).total).toBe(testLines(cur).total);
  });
});

describe("효력 단가표를 쓰지 않는 모델", () => {
  const g = (id: string) => ({ id, label: id, role: "test" as const, treat: "", dose: "", n: 8 });
  const none = { cost_animal: null, cost_dosing: null, cost_eval: null, cost_path: null, cost_report: null };
  const pd = { model: "건선", induction: "", groups: [g("a"), g("b")], lanes: [], endpoints: [], costs: { cost_animal: 5_000_000, cost_dosing: 1_000_000, cost_eval: 1_000_000, cost_path: 1_000_000, cost_report: 1_000_000 }, perGroup: none, perAnimal: null };
  const t = testFromCatalog(row("효력시험(약효)", "피부·모발", { unit: "total", std_price: 9_000_000, kd: { pd } }), []);
  it("군이 늘었는데 군당 금액이 없으면 미정, 단가를 넣으면 더한다", () => {
    const cur: DocTest = { ...t, kd: { pd: { ...pd, groups: [...pd.groups, g("c")] } } };
    expect(rateGaps(cur).map((x) => x.gap.rateId)).toEqual(["group"]);
    const done = setRateAdd(cur, "group", "군", 2_000_000);
    expect(testLines(done).total).toBe(11_000_000);
    expect(kindRows(done)!.reduce((a, r) => a + r.amount, 0)).toBe(11_000_000);
  });
});

describe("개별 분석 기관 표준 구성", () => {
  const key = "단백질·면역 분석", s = emptySheet(key), ids = anaSlots(key, s).filter((x) => x.unit !== "1식" && x.unit !== "1부").slice(0, 2).map((x) => x.id);
  const use = (on: string[], std?: { on: string[]; n: number; m: number }): AnaUse => ({ key, use: true, sheet: { ...s, price: Object.fromEntries(ids.map((x, i) => [x, (i + 1) * 10_000])), ...(std ? { std } : {}) }, pick: { on, m: 1, runs: 1, female: null, organs: null, qty: {} } });
  it("표준 구성이 없으면 null", () => { expect(anaStd(use([]))).toBeNull(); });
  it("기준가와 달라진 줄의 합이 지금 금액", () => {
    const u = use(ids, { on: [ids[0]], n: 10, m: 1 }), std = anaStd(u)!, diff = anaDiff(u, 20, std);
    expect(diff.map((d) => d.was)).toEqual(["10회", "미포함"]);
    expect(anaTotal(std.use, std.n) + diff.reduce((a, d) => a + d.amount, 0)).toBe(anaTotal(u, 20));
    expect(anaTotal(u, 20)).toBeGreaterThan(0);
  });
});

describe("달라진 곳 목록", () => {
  it("조건 변경은 금액 없이, 수량 변경은 앞뒤 값과 금액으로", () => {
    const t = testFromCatalog(row("일반독성", "반복투여 4주", { std_price: 50_000_000, species: ["SD 랫드"], route: "경구(PO)", groups_ctrl: 1, groups_test: 3, per_sex: 10 }), [rate("group", "군", 8_000_000)]);
    const cur: DocTest = { ...t, cond: { ...t.cond, route: "정맥(IV)" }, groups: [...t.groups, { ...t.groups[1], id: "x", label: "G5" }] };
    expect(docChanges(cur)).toEqual([
      expect.objectContaining({ item: "투여 경로", was: "경구(PO)", now: "정맥(IV)", amount: null }),
      expect.objectContaining({ item: "투여군", was: "4군", now: "5군", amount: 8_000_000 }),
    ]);
  });
});
