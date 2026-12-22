import { describe, expect, it } from "vitest";
import { pdPrice } from "@/lib/pd-price";
import { itemFromDb, previewImport, unitLabel, type AnyUnit } from "@/lib/price-book";
import { DEFAULT_SHEET, adjustPct, adjustPrice, applyConds, cleanSheet, colVals, freqCount, matrixOf, matrixVals, readSheetRows, withGroup } from "@/lib/price-sheet";

const UNITS = new Map<string, AnyUnit>([["마리당", "head"], ["마리·회", "head_time"]]);

describe("단가표 모양 (0061)", () => {
  it("빈 값이면 처음 모양, 처음 분류·칸은 지울 수 없고 숨기기만", () => {
    expect(cleanSheet(null)).toEqual(DEFAULT_SHEET);
    const s = cleanSheet({ cats: [{ k: "dosing", label: "투여 방법", cols: [{ k: "size", label: "x", hide: true }, { k: "f_vol", label: "투여 부피" }] }, { k: "c_lab", label: "임상병리", hide: true, cols: [] }, { k: "evil", label: "x" }] });
    expect(s.cats).toHaveLength(10);
    expect(s.cats[0]).toMatchObject({ k: "dosing", label: "투여 방법" });
    expect(s.cats[0].cols.map((c) => [c.k, !!c.hide, !!c.own])).toEqual([["size", true, false], ["f_vol", false, true], ["route", false, false], ["again", false, false]]);
    expect(s.cats[1]).toEqual({ k: "c_lab", label: "임상병리", own: true, cols: [] });
  });

  it("처음 값은 숨기고, 추가한 값은 뒤에 붙는다", () => {
    const s = cleanSheet({ vals: { "animal.sex": { hide: ["암컷", "없는 값"], add: ["암수 혼합", "수컷"] }, "animal.supplier": { add: ["가온바이오"] }, "x.y": { add: ["z"] } }, units: ["런당", "u:런당", ""] });
    expect(colVals(s, "animal", "sex")).toEqual(["수컷", "암수 혼합"]);
    expect(colVals(s, "animal", "supplier")).toEqual(["가온바이오"]);
    expect(s.vals["x.y"]).toBeUndefined();
    expect(s.units.map(unitLabel)).toEqual(["런당"]);
  });

  it("예전 줄: 주령 숫자에 주를 붙이고, 구분은 계통에서 채운다", () => {
    const it0 = itemFromDb({ id: "1", category: "animal", unit: "head", name: "SD 랫드", price: 1, attrs: { strain: "SD", species: "랫드", weeks: "7" } })!;
    expect(it0.attrs.weeks).toBe("7주");
    expect(withGroup(it0.attrs).group).toBe("설치류 비근교계(outbred)");
    expect(withGroup({ species: "개" }).group).toBe("비설치류");
  });
});

describe("엑셀 올리기", () => {
  const rows = [
    ["항목", "계통", "주령", "사육 온도", "단위", "단가 (원)"],
    ["SD 랫드", "SD", 7, "", "마리당", 46000],
    ["SD 랫드 13주", "SD", "13주", "22도", "상자당", "50,000"],
    ["C57", "C57BL/6", "6주", "", "마리당", "약 4만"],
  ];
  const cur = [itemFromDb({ id: "sd", category: "animal", unit: "head", name: "SD 랫드", price: 45000, attrs: { strain: "SD", weeks: "7" } })!];

  it("새 조건을 모으고, 더하면 새 줄·바뀜·오류로 나눈다", () => {
    const r = readSheetRows(DEFAULT_SHEET, "동물", rows, UNITS);
    expect(r.conds.map((c) => [c.kind, c.label])).toEqual([["col", "사육 온도"], ["unit", "상자당"], ["val", "13주"]]);
    const a = applyConds(DEFAULT_SHEET, r.rows, r.conds);
    expect(previewImport(a.rows, cur, a.sheet).map((x) => x.status)).toEqual(["changed", "new", "error"]);
    const k = a.sheet.cats[0].cols.at(-1)!;
    expect(k).toMatchObject({ label: "사육 온도", own: true });
    expect(a.rows[1].attrs[k.k]).toBe("22도");
  });

  it("고르지 않은 새 칸은 버리고, 고르지 않은 단위의 줄은 오류", () => {
    const r = readSheetRows(DEFAULT_SHEET, "동물", rows, UNITS);
    const a = applyConds(DEFAULT_SHEET, r.rows, []);
    expect(Object.keys(a.rows[1].attrs)).toEqual(["strain", "weeks"]);
    expect(previewImport(a.rows, cur, a.sheet).map((x) => x.status)).toEqual(["changed", "error", "error"]);
    expect(readSheetRows(DEFAULT_SHEET, "모르는 시트", rows, UNITS).unknown).toBe(true);
  });
});

describe("투여 횟수 용어", () => {
  it("기간에서 총 회수와 같은 날 2회째 이후를 센다", () => {
    expect(freqCount("qd", 28)).toEqual({ times: 28, again: 0 });
    expect(freqCount("BID", 28)).toEqual({ times: 56, again: 28 });
    expect(freqCount("qw", 28)).toEqual({ times: 4, again: 0 });
    expect(freqCount("biw", 10)).toEqual({ times: 4, again: 0 });
    expect(freqCount("q2w", 28)).toEqual({ times: 2, again: 0 });
    expect(freqCount("single", 28)).toEqual({ times: 1, again: 0 });
    expect(freqCount("xyz", 28)).toBeNull();
  });

  it("같은 날 2회째부터는 그 단가로 계산하고, 비어 있으면 1회째와 같다", () => {
    const item = (again?: string) => itemFromDb({ id: "po", category: "dosing", unit: "head_time", name: "경구", price: 3000, attrs: again ? { again } : {} })!;
    const use = [{ itemId: "po", who: "all" as const, times: 56, per: 1, again: 28 }];
    const g = [{ id: "g", role: "test" as const, n: 40 }];
    expect(pdPrice(g, use, [item("2,000")], 0).total).toBe(40 * (28 * 3000 + 28 * 2000));
    expect(pdPrice(g, use, [item()], 0).total).toBe(40 * 56 * 3000);
  });
});

describe("행렬 모양", () => {
  const cat = (s: typeof DEFAULT_SHEET, k: string) => s.cats.find((c) => c.k === k)!;
  it("처음 값: 동물은 업체 탭에 계통 × 성별과 주령, 투여는 경로와 동물 구분", () => {
    expect(matrixOf(DEFAULT_SHEET, cat(DEFAULT_SHEET, "animal"))).toEqual({ tab: "supplier", r1: "strain", r2: "sex", c: "weeks" });
    expect(matrixOf(DEFAULT_SHEET, cat(DEFAULT_SHEET, "dosing"))).toEqual({ tab: "", r1: "route", r2: "", c: "size" });
    expect(matrixOf(DEFAULT_SHEET, cat(DEFAULT_SHEET, "model"))).toEqual({ tab: "", r1: "method", r2: "", c: "reagent" });
  });
  it("기관이 정한 모양을 저장하고, 없는 칸이나 겹친 칸은 버린다", () => {
    const mx = { tab: "group", r1: "strain", r2: "", c: "supplier" };
    const s = cleanSheet({ mx: { animal: mx, dosing: { r1: "route", c: "route" }, housing: { r1: "x", c: "species" } } });
    expect(s.mx).toEqual({ animal: mx });
    expect(matrixOf(s, cat(s, "animal"))).toEqual(mx);
    const hid = cleanSheet({ mx: { animal: mx }, cats: [{ k: "animal", label: "동물", cols: [{ k: "strain", hide: true }] }] });
    expect(matrixOf(hid, cat(hid, "animal"))).toEqual({ tab: "", r1: "group", r2: "", c: "species" });
  });
  it("단가가 쓰는 값과 빈 값까지 축에 놓아 모든 단가가 보인다", () => {
    expect(matrixVals(DEFAULT_SHEET, "animal", "sex", [{ attrs: { sex: "암수 혼합" } }, { attrs: {} }])).toEqual(["수컷", "암컷", "암수 혼합", ""]);
    expect(matrixVals(DEFAULT_SHEET, "animal", "supplier", [])).toEqual([""]);
  });
});

describe("일괄 조정", () => {
  const a = { all: 3, cats: { animal: 5, dosing: 0 }, suppliers: { 가온바이오: -2 }, unit: 10 };
  it("업체, 분류, 전체 순서로 하나만 쓴다", () => {
    expect([adjustPct(a, "animal", "가온바이오"), adjustPct(a, "animal", "다른 곳"), adjustPct(a, "dosing", "가온바이오"), adjustPct(a, "report", "")]).toEqual([-2, 5, 0, 3]);
  });
  it("정한 단위로 반올림하고 0원으로 만들지 않는다", () => {
    expect([adjustPrice(46000, 4.5, 10), adjustPrice(46000, 4.5, 1000), adjustPrice(300, 5, 1000), adjustPrice(1000, -2, 1)]).toEqual([48070, 48000, 315, 980]);
  });
});
