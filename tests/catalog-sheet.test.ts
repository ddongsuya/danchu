import { describe, expect, it } from "vitest";
import { catalogItems, itemKey, newVariant, type CatalogRow } from "@/lib/catalog";
import { cleanSheets, readStd, stdPayload, stdWorkbook, STD_SHEETS } from "@/lib/catalog-sheet";
import { emptyPk, newPdGroup, newPkGroup } from "@/lib/kind-design";
import type { Cell, Sheet } from "@/lib/xlsx";

const items = catalogItems();
const PD = "효력시험(약효)", PK = "PK/TK/ADME·생체시료분석";
const itemOf = (category: string, item?: string) => items.find((x) => x.category === category && (!item || x.item === item))!;
const row = (category: string, item: string | undefined, id: string, p: Partial<CatalogRow>): CatalogRow => ({ ...newVariant(itemOf(category, item)), id, ...p });

const tox = row("일반독성", "반복투여 4주", "11111111-1111-4111-8111-111111111111", { species: ["SD 랫드"], route: "경구(PO)", routes: ["경구(PO)"], groups_ctrl: 1, groups_test: 3, per_sex: 10, dosing: "28일 · 1일 1회", weeks: 16, std_price: 33_800_000 });
const pd = row(PD, undefined, "22222222-2222-4222-8222-222222222222", {
  species: ["C57BL/6 마우스"], weeks: 6,
  kd: { pd: { model: "DSS 유도 대장염", induction: "DSS 음수", groups: [newPdGroup("normal", 8), newPdGroup("vehicle", 8), newPdGroup("positive", 8), newPdGroup("test", 8), newPdGroup("test", 8)], lanes: [], endpoints: ["DAI", "대장 길이"], costs: { cost_animal: 7_000_000, cost_dosing: 3_000_000, cost_eval: 4_000_000, cost_path: 7_000_000, cost_report: 4_000_000 }, perGroup: { cost_animal: null, cost_dosing: null, cost_eval: null, cost_path: null, cost_report: null }, perAnimal: null } },
});
const pkItem = items.find((x) => x.category === PK && /PK|약물동태/.test(x.item))!;
const pk = row(PK, pkItem.item, "33333333-3333-4333-8333-333333333333", {
  species: ["SD 랫드"], route: "정맥(IV)", routes: ["정맥(IV)", "경구(PO)"],
  kd: { pk: { ...emptyPk(), types: ["단회 PK"], groups: [newPkGroup(3), newPkGroup(3)], times: ["5분", "1시간", "24시간"], matrix: ["혈장"], collect: "sparse", animal: 5_000_000, perSample: 90_000, report: 2_000_000 } },
});
const all = [tox, pd, pk];

const plain = (s: Sheet) => ({ name: s.name, rows: s.rows.map((r) => r.map((c: Cell) => (c && typeof c === "object" ? c.v : c))) });
const book = () => stdWorkbook(all, items).map(plain);
const cell = (b: ReturnType<typeof book>, sheet: string, item: string, col: string) => {
  const s = b.find((x) => x.name === sheet)!;
  const r = s.rows.findIndex((x) => x[1] === item), c = STD_SHEETS.find((x) => x.name === sheet)!.cols.indexOf(col);
  return { set: (v: string | number | null) => { s.rows[r][c] = v; }, get: () => s.rows[r][c] };
};

describe("시험 표준 엑셀", () => {
  it("갈래마다 시트가 따로 있고, 표준이 없는 시험은 빈 줄로 나온다", () => {
    const b = book();
    expect(b.map((s) => s.name)).toEqual(["독성", "효력", "PK", "고를 수 있는 값"]);
    expect(b[0].rows[0].slice(0, 4)).toEqual(["대분류", "시험", "동물종", "투여 경로"]);
    expect(b[1].rows[0]).toContain("질환 모델");
    expect(b[2].rows[0]).toContain("채혈 방식");
    const tk = b[0].rows.find((r) => r[1] === "반복투여 13주")!;
    expect(tk.slice(2).every((v) => v == null)).toBe(true);
    expect(cell(b, "PK", pk.item, "채혈 방식").get()).toBe("교차채혈");
    expect(cell(b, "효력", pd.item, "시험군 수").get()).toBe(2);
  });

  it("내려받은 그대로 올리면 모두 같음이다", () => {
    const r = readStd(book(), all, items);
    expect(r.lines.map((l) => l.status)).toEqual(["same", "same", "same"]);
    expect(r.rows).toEqual([]);
  });

  it("표준가와 군 구성을 고치면 그 칸만 바뀜으로 나온다", () => {
    const b = book();
    cell(b, "독성", "반복투여 4주", "표준가(원)").set("35,000,000");
    cell(b, "독성", "반복투여 4주", "군당 암수 각(마리)").set(12);
    const r = readStd(b, all, items);
    const l = r.lines.find((x) => x.item === "반복투여 4주")!;
    expect(l.status).toBe("changed");
    expect(l.changes).toEqual([["군당 암수 각(마리)", "10", "12"], ["표준가(원)", "33,800,000", "35,000,000"]]);
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0]).toMatchObject({ id: tox.id, per_sex: 12, std_price: 35_000_000, price_min: 35_000_000, groups_test: 3 });
  });

  it("빈 줄에 적으면 새 줄이 된다", () => {
    const b = book();
    cell(b, "독성", "반복투여 13주", "동물종").set("SD 랫드, Wistar 랫드");
    cell(b, "독성", "반복투여 13주", "투여 경로").set("경구(PO)");
    cell(b, "독성", "반복투여 13주", "표준가(원)").set(98_000_000);
    const r = readStd(b, all, items);
    const l = r.lines.find((x) => x.item === "반복투여 13주")!;
    expect(l.status).toBe("new");
    expect(r.rows[0]).toMatchObject({ item_key: itemKey("일반독성", "반복투여 13주"), species: ["SD 랫드", "Wistar 랫드"], route: "경구(PO)", std_price: 98_000_000 });
  });

  it("효력은 역할별 군 수와 비용 다섯 칸을 고친다", () => {
    const b = book();
    cell(b, "효력", pd.item, "시험군 수").set(3);
    cell(b, "효력", pd.item, "군당 마릿수").set(10);
    cell(b, "효력", pd.item, "병리(원)").set(7_500_000);
    const r = readStd(b, all, items);
    const p = r.rows[0].kd!.pd!;
    expect(p.groups.map((g) => `${g.role}:${g.n}`)).toEqual(["normal:10", "vehicle:10", "positive:10", "test:10", "test:10", "test:10"]);
    expect(p.groups.slice(0, 5).map((g) => g.id)).toEqual(pd.kd!.pd!.groups.map((g) => g.id));
    expect(p.costs.cost_path).toBe(7_500_000);
    expect(p.endpoints).toEqual(["DAI", "대장 길이"]);
  });

  it("PK는 채혈 방식·시점·검체당 단가를 고친다", () => {
    const b = book();
    cell(b, "PK", pk.item, "채혈 방식").set("시점별 희생");
    cell(b, "PK", pk.item, "채혈 시점").set("5분, 30분, 2시간, 24시간");
    cell(b, "PK", pk.item, "검체당 분석 단가(원)").set("95,000");
    const p = readStd(b, all, items).rows[0].kd!.pk!;
    expect([p.collect, p.times.length, p.perSample, p.groups.length]).toEqual(["terminal", 4, 95_000, 2]);
  });

  it("틀린 값은 오류 줄로 남기고 저장하지 않는다", () => {
    const b = book();
    cell(b, "독성", "반복투여 4주", "표준가(원)").set("약 3천만");
    cell(b, "PK", pk.item, "동물종").set("햄스터");
    b[0].rows.push(["일반독성", "없는 시험", "SD 랫드"]);
    const r = readStd(b, all, items);
    expect(r.lines.filter((l) => l.status === "error").map((l) => l.error)).toEqual(["표준가(원) 칸은 숫자만 적어 주세요.", "시험 이름이 양식과 달라요.", "동물종 칸의 \"햄스터\"는 \"고를 수 있는 값\" 시트에 없어요."]);
    expect(r.rows).toEqual([]);
  });

  it("저장할 때는 그 시험의 줄을 모두, 있던 순서대로 보낸다", () => {
    const second = { ...tox, id: "44444444-4444-4444-8444-444444444444", species: ["비글"], sort: 1 };
    const b = stdWorkbook([tox, second, pd, pk], items).map(plain);
    b[0].rows.find((r) => r[1] === "반복투여 4주" && r[2] === "비글")![STD_SHEETS[0].cols.indexOf("표준가(원)")] = 120_000_000;
    cell(b, "독성", "반복투여 13주", "표준가(원)").set(98_000_000);
    const r = readStd(b, [tox, second, pd, pk], items);
    const out = stdPayload([tox, second, pd, pk], r.rows);
    expect(out.map((x) => `${x.item}:${x.species[0] ?? ""}:${x.std_price}`)).toEqual(["반복투여 4주:SD 랫드:33800000", "반복투여 4주:비글:120000000", "반복투여 13주::98000000"]);
  });

  it("에이전트가 보낸 시트는 모양이 맞을 때만 받는다", () => {
    expect(cleanSheets([{ name: "독성", rows: [["대분류", "시험"], ["일반독성", "반복투여 4주", null, 3]] }])).toEqual([{ name: "독성", rows: [["대분류", "시험"], ["일반독성", "반복투여 4주", null, 3]] }]);
    for (const bad of [null, [], [{ name: "독성" }], [{ name: 1, rows: [] }], [{ name: "독성", rows: [[{ v: 1 }]] }], [{ name: "독성", rows: Array.from({ length: 401 }, () => []) }]]) expect(cleanSheets(bad)).toBeNull();
  });
});
