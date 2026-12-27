import { describe, expect, it } from "vitest";
import { ANALYSES, ANALYSIS_KEYS, ANA_HEAD, anaFor, anaLines, anaOpen, anaRows, anaSlots, anaTotal, anaXlsRows, baseQty, cleanAnaSheet, cleanAnaUse, emptySheet, firstPick, newPrices, organCount, plateOf, readAnaXls, type AnaSheet, type AnaUse } from "@/lib/analysis";
import { catalogItems, itemKey, newVariant } from "@/lib/catalog";
import { kindRows, testFromCatalog, testLines } from "@/lib/quote-doc";
import { withAnalysis } from "@/lib/quote-checks";
import { priceMissing } from "@/lib/quote-checks";

const use = (key: string, s: Partial<AnaSheet>, on: string[], p: Partial<AnaUse["pick"]> = {}): AnaUse => ({ key, use: true, sheet: { ...emptySheet(key), ...s }, pick: { on, m: 1, runs: 1, female: null, organs: null, qty: {}, ...p } });
const OTHER = "기타(임상병리·조직병리 등)";

describe("개별 분석 단가", () => {
  it("분석 15개가 모두 견적서 줄을 낸다", () => {
    expect(ANALYSIS_KEYS).toHaveLength(15);
    for (const k of ANALYSIS_KEYS) { const L = anaSlots(k, emptySheet(k)); expect(L.length, k).toBeGreaterThan(3); expect(new Set(L.map((x) => x.id)).size, k).toBe(L.length); }
  });
  it("시험 표준의 개별 분석 항목이 모두 분석 하나로 이어진다", () => {
    const miss = catalogItems().filter((i) => i.category === OTHER).filter((i) => !ANALYSES[i.item] && i.item !== "시험물질·조제물 분석");
    expect(miss).toEqual([]);
  });
  it("임상병리: 항목 × 샘플, 패널은 샘플당, QC 무료 기준", () => {
    const s = { price: { "혈액학적검사|RBC": 1000, "응고검사|패널": 5000, "qc|QC": 30000, [`fixed|시료 접수·보관`]: 100000 }, qcFree: 50 };
    const on = ["혈액학적검사|RBC", "응고검사|패널", "qc|QC", "fixed|시료 접수·보관"];
    expect(anaTotal(use("임상병리", s, on, { runs: 2 }), 40)).toBe(40 * 1000 + 40 * 5000 + 2 * 30000 + 100000);
    expect(anaTotal(use("임상병리", s, on, { runs: 2 }), 50)).toBe(50 * 6000 + 100000);
  });
  it("플레이트당은 올림, 반복 측정은 샘플당일 때만 곱한다", () => {
    const u = use("단백질·면역 분석", { price: { "방법|ELISA": 10 }, cap: 40, basis: { "계산 기준": "플레이트(런)당", "반복 측정": "중복(2회)" } }, ["방법|ELISA"]);
    expect(baseQty(u, "방법|ELISA", 48)).toBe(2);
    expect(baseQty({ ...u, sheet: { ...u.sheet, basis: { "계산 기준": "샘플당", "반복 측정": "중복(2회)" } } }, "방법|ELISA", 48)).toBe(96);
    // 플레이트 검체 수를 안 정했으면 수량이 없어 견적을 막는다
    expect(anaOpen({ ...u, sheet: { ...u.sheet, cap: null } }, 48)).toBe(true);
  });
  it("조직병리: 암수 장기 수 합, 요청 장기 수, 슬라이드 올림, 특수염색 단가", () => {
    const u = use("조직병리", { price: { "histo|make": 10, "histo|read": 20, "histo|special": 5 } }, ["histo|make", "histo|read", "stain|H&E", "stain|PAS"], { female: 4 });
    const M = organCount(u.sheet, "M"), F = organCount(u.sheet, "F");
    expect(M).toBe(F + 1);
    expect(anaTotal(u, 10)).toBe((6 * M + 4 * F) * 35);
    expect(anaTotal({ ...u, pick: { ...u.pick, organs: 7 } }, 10)).toBe(70 * 35);
    const s = { ...u, sheet: { ...u.sheet, make: "slide" as const, perSlide: 3, read: "animal" as const }, pick: { ...u.pick, organs: 7 } };
    expect(anaTotal(s, 10)).toBe(30 * 10 + 10 * 20 + 30 * 5);
  });
  it("생체시료 분석: 검증 일괄 또는 항목별, ISR 은 1,000개까지 10%", () => {
    const u = use("약물·대사체 정량", { price: { "val|main": 100, "run|샘플 분석": 3, "run|ISR 재분석": 3 } }, ["val|main", "run|샘플 분석", "run|ISR 재분석"]);
    expect(anaTotal(u, 48)).toBe(100 + 48 * 3 + 5 * 3);
    expect(baseQty(u, "run|ISR 재분석", 1200)).toBe(110);
    expect(anaSlots(u.key, { ...u.sheet, split: true }).filter((x) => x.id.startsWith("main|"))).toHaveLength(12);
  });
  it("요청 글에 나온 항목을 먼저 고르고, 없으면 임상병리는 전 영역", () => {
    const e = emptySheet("단백질·면역 분석");
    expect(firstPick("단백질·면역 분석", e, "혈청에서 IL-6 와 TNF-α 를 elisa 로").on).toEqual(["방법|ELISA", "측정 항목|IL-6", "측정 항목|TNF-α"]);
    const c = { ...emptySheet("임상병리"), price: { "요검사|패널": 1 } };
    expect(firstPick("임상병리", c, "").on).toHaveLength(11 + 3 + 20 + 1 + 5);
    expect(firstPick("임상병리", c, "생화학적 검사만").on).toHaveLength(20);
  });
  it("저장 값 정리: 모르는 값은 처음 값으로, 금액은 숫자만", () => {
    const s = cleanAnaSheet("단백질·면역 분석", { basis: { "계산 기준": "x" }, price: { "방법|ELISA": "1200", bad: 3, "방법|x": -1 }, qcCycle: "?", own: { "측정 항목": ["IL-17", " "] } });
    expect(s.basis["계산 기준"]).toBe("샘플당");
    expect(s.price).toEqual({ "방법|ELISA": 1200 });
    expect(s.own).toEqual({ "측정 항목": ["IL-17"] });
    expect(cleanAnaUse({ key: "없음" })).toBeUndefined();
  });
});

describe("견적서 연결", () => {
  const item = (cat: string, name: string) => catalogItems().find((x) => x.key === itemKey(cat, name))!;
  const sheets = {
    임상병리: { ...emptySheet("임상병리"), price: Object.fromEntries(ANALYSES["임상병리"].areas.map(([a], i) => [`${a}|패널`, 1000 * (i + 1)])) },
    "조제물분석·validation": { ...emptySheet("조제물분석·validation"), price: { "run|함량": 234000 } },
  };
  it("1식 금액이 없으면 항목 단가로 합계를 낸다", () => {
    const t = withAnalysis(testFromCatalog(newVariant(item(OTHER, "임상병리")), []), sheets, "", 40);
    expect(testLines(t).total).toBe(40 * 15000);
    expect(kindRows(t)!.reduce((a, r) => a + r.amount, 0)).toBe(testLines(t).total);
    expect(priceMissing(t)).toBe(false);
    expect(anaRows(t.kd!.other!.ana!, 40)).toHaveLength(5);
  });
  it("고른 항목이 없으면 금액 없음으로 남는다", () => {
    const s = { "단백질·면역 분석": { ...emptySheet("단백질·면역 분석"), price: { "방법|ELISA": 5000 } } };
    const row = newVariant(item(OTHER, "단백질·면역 분석"));
    expect(priceMissing(withAnalysis(testFromCatalog(row, []), s, "", 40))).toBe(true);
    // 1식 금액이 있는 기관은 그 금액으로 시작한다
    const lot = withAnalysis(testFromCatalog({ ...row, std_price: 8_500_000 }, []), s, "", 40);
    expect(testLines(lot).total).toBe(8_500_000);
    expect(lot.kd!.other!.ana!.use).toBe(false);
  });
  it("조제물 함량은 그 줄만, 단가가 없는 검량선은 시험 표준 금액 그대로", () => {
    const t = withAnalysis(testFromCatalog({ ...newVariant(item("조제물분석", "함량")), std_price: 1 }, []), sheets, "", 6);
    expect(anaLines(t.kd!.other!.ana!, 6).map((l) => l.label)).toEqual(["함량"]);
    expect(testLines(t).total).toBe(6 * 234000);
    expect(anaFor(sheets, "조제물분석::검량선", "", 6, true)).toBeNull();
  });
});

describe("요청 글에서 고르는 처음 값", () => {
  const sheet = (key: string) => ({ ...emptySheet(key), price: { "histo|make": 1, "histo|read": 1, "측정|qPCR": 1 } });
  it("조직병리는 적힌 장기 수로 시작하고, 기간의 간은 장기로 보지 않는다", () => {
    expect(firstPick("조직병리", sheet("조직병리"), "간과 신장 H&E 판독").organs).toBe(2);
    expect(firstPick("조직병리", sheet("조직병리"), "투여 기간 4주, 전 장기").organs).toBeNull();
  });
  it("유전자 수를 읽는다", () => {
    expect(firstPick("유전자·분자 분석", sheet("유전자·분자 분석"), "염증 유전자 qPCR 3개").m).toBe(3);
  });
});

describe("견적서에서 넣은 단가를 시험 표준에도 저장", () => {
  const k = "임상병리";
  it("표준에 비어 있는 단가만 고른다. 있는 단가·무료·표준에 없는 항목은 뺀다", () => {
    const std = { ...emptySheet(k), price: { "혈액학적검사|RBC": 1000 }, free: ["report|raw data"] };
    const used = { ...std, own: { 혈액학적검사: ["새 항목"] }, price: { "혈액학적검사|RBC": 1200, "혈액학적검사|HGB": 900, "report|raw data": 5, "혈액학적검사|새 항목": 7 } };
    expect(newPrices(k, std, used)).toEqual({ "혈액학적검사|HGB": 900 });
  });
  it("계산 단위가 그 사이 바뀐 줄은 넣지 않는다", () => {
    const e = emptySheet("단백질·면역 분석");
    const used = { ...e, basis: { ...e.basis, "계산 기준": "플레이트(런)당" }, price: { "방법|ELISA": 500000, "report|정식 보고서": 100 } };
    expect(newPrices("단백질·면역 분석", e, used)).toEqual({ "report|정식 보고서": 100 });
  });
});

describe("플레이트", () => {
  it("장 수는 올림, 남는 자리와 다음 장이 되는 검체 수", () => {
    expect(plateOf(40, 40)).toEqual({ plates: 1, spare: 0, upto: 40 });
    expect(plateOf(41, 40)).toEqual({ plates: 2, spare: 39, upto: 80 });
    expect(plateOf(0, 40)).toBeNull();
    expect(plateOf(10, null)).toBeNull();
  });
  it("약물·대사체 정량도 런당으로 낼 수 있다. ISR 은 재분석 검체 수로 따로 올림", () => {
    const u = use("약물·대사체 정량", { cap: 40, basis: { "계산 기준": "플레이트(런)당" } }, []);
    expect([baseQty(u, "run|샘플 분석", 96), baseQty(u, "run|ISR 재분석", 96), baseQty(u, "run|PK 파라미터 계산", 96)]).toEqual([3, 1, 1]);
    expect(baseQty(use("약물·대사체 정량", { cap: 40 }, []), "run|샘플 분석", 96)).toBe(96);
  });
});

describe("개별 분석 엑셀", () => {
  const cells = (k: string, s: AnaSheet) => [ANA_HEAD, ...anaXlsRows(k, s).map((r) => [r.group, r.label, r.unit, r.value ?? "", r.free ? "무료" : ""])];
  it("내려받은 양식을 그대로 올리면 15개 모두 바뀐 것이 없다", () => {
    for (const k of ANALYSIS_KEYS) {
      const e = emptySheet(k), id = anaSlots(k, e)[0].id, s = { ...e, price: { [id]: 1234 }, free: ["report|raw data"] };
      const got = readAnaXls(k, s, cells(k, s));
      expect(got.lines.filter((l) => l.status !== "same"), k).toEqual([]);
      expect(got.sheet, k).toEqual(s);
    }
  });
  it("새 값·바뀜·새 항목·오류를 가르고 빈 칸은 그대로 둔다", () => {
    const k = "단백질·면역 분석", s = { ...emptySheet(k), price: { "방법|ELISA": 1000, "방법|Multiplex": 5 } };
    const { sheet, lines } = readAnaXls(k, s, [ANA_HEAD, ["방법", "ELISA", "", "2,000", ""], ["방법", "Multiplex", "", "", ""], ["방법", "MSD", "", 3000, ""], ["계산 기준", "계산 기준", "", "플레이트(런)당", ""], ["계산 기준", "한 플레이트(런) 검체 수", "", 40, ""], ["보고서", "raw data", "", "", "O"], ["없는 구분", "x", "", 1, ""], ["방법", "Western blot", "", "약 3만", ""]]);
    expect(lines.map((l) => l.status)).toEqual(["changed", "new", "changed", "new", "new", "error", "error"]);
    expect(sheet.price).toEqual({ "방법|ELISA": 2000, "방법|Multiplex": 5, "방법|MSD": 3000 });
    expect(sheet.own.방법).toEqual(["MSD"]);
    expect([sheet.basis["계산 기준"], sheet.cap, sheet.free]).toEqual(["플레이트(런)당", 40, ["report|raw data"]]);
    expect(cleanAnaSheet(k, sheet)).toEqual(sheet);
  });
  it("머리줄이 다르면 읽지 않는다", () => { expect(readAnaXls("임상병리", emptySheet("임상병리"), [["a", "b"]]).lines[0].status).toBe("error"); });
});
