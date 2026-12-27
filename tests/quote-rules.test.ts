import { describe, expect, it } from "vitest";
import { docTotals, testFromCatalog, testLines, type DocData, type Rate } from "@/lib/quote-doc";
import { EMPTY_RULES, adjustAmount, cleanRules, isEmptyRules, nonGlpDeduction, overDiscountLimit, roundWon, ruleExample, type QuoteRules } from "@/lib/quote-rules";
import type { CatalogRow } from "@/lib/catalog";

// 계산 확인용 가상의 값 (어느 기관의 실제 단가도 아니다)
const row = {
  id: "00000000-0000-0000-0000-000000000009",
  item_key: "tox.single",
  category: "일반독성",
  item: "단회투여 독성",
  available: true,
  glp: "GLP",
  species: ["SD rat"],
  route: "경구",
  method: "식약처 독성시험기준",
  groups_ctrl: 1,
  groups_test: 3,
  per_sex: 5,
  recovery_weeks: 0,
  recovery_per_sex: 0,
  dosing: "1회",
  weeks: 6,
  includes: [],
  options: [],
  unit: "total",
  price_min: null,
  price_max: null,
  extra: {},
  note: null,
  last_amount: null,
  last_weeks: null,
  last_quoted_at: null,
  std_price: 23_456_000,
  std_price_nonglp: 19_000_000,
} as unknown as CatalogRow;
const rates: Rate[] = [];

const rules = (p: Partial<QuoteRules>): QuoteRules => ({ ...EMPTY_RULES, ...p });
const nonGlp = () => { const t = testFromCatalog(row, rates); t.cond = { ...t.cond, glp: "Non-GLP" }; return t; };
const doc = (r: QuoteRules | null, discount = 0, tests = [testFromCatalog(row, rates)]): DocData =>
  ({ tests, visible: { perTest: true, adjust: true, formula: false }, discount, terms: { pay: "", extra: "", note: "" }, glp: "", rules: r });

describe("규칙이 비면 금액이 그대로", () => {
  it("빈 규칙과 규칙 없음은 같은 금액", () => {
    const t = nonGlp();
    expect(isEmptyRules(EMPTY_RULES)).toBe(true);
    expect(testLines(t, EMPTY_RULES)).toEqual(testLines(t));
    const one = [testFromCatalog(row, rates)];
    expect(docTotals(doc(EMPTY_RULES, 0, one))).toEqual(docTotals(doc(null, 0, one)));
  });
  it("이상한 저장 값은 빈 규칙으로", () => {
    expect(cleanRules(null)).toEqual(EMPTY_RULES);
    expect(cleanRules("x")).toEqual(EMPTY_RULES);
    const c = cleanRules({ nonGlp: { method: "rate", pct: 500 }, adjust: { tox: -99, pk: 300 }, discountLimit: 0, round: { unit: 123, at: "x" } });
    expect(c.nonGlp.pct).toBe(90);
    expect(c.adjust.tox).toBe(-50);
    expect(c.adjust.pk).toBe(100);
    expect(c.discountLimit).toBeNull();
    expect(c.round.unit).toBe(0);
    expect(c.round.at).toBe("test");
  });
});

describe("비GLP 전환", () => {
  it("정률: 금액의 % 를 따로 줄로 뺀다", () => {
    const t = nonGlp();
    const raw = testLines(t).total;
    const r = testLines(t, rules({ nonGlp: { method: "rate", pct: 20, items: [] } }));
    const line = r.lines.find((l) => l.kind === "nonglp");
    expect(line?.amount).toBe(-Math.round(raw * 0.2));
    expect(r.total).toBe(raw - Math.round(raw * 0.2));
  });
  it("GLP 그대로면 빼지 않는다", () => {
    const t = testFromCatalog(row, rates);
    expect(testLines(t, rules({ nonGlp: { method: "rate", pct: 20, items: [] } })).total).toBe(testLines(t).total);
  });
  it("항목 차감은 합계를 넘지 않는다", () => {
    const t = nonGlp();
    const raw = testLines(t).total;
    const r = testLines(t, rules({ nonGlp: { method: "items", pct: 0, items: [{ id: "a", label: "QA 점검", amount: 3_000_000 }, { id: "b", label: "보관", amount: 999_000_000 }] } }));
    expect(r.total).toBe(0);
    expect(r.lines.find((l) => l.kind === "nonglp")?.amount).toBe(-raw);
  });
  it("별도 가격: 대표 조건이면 표준가와 비GLP 표준가의 차액", () => {
    const d = nonGlpDeduction(rules({ nonGlp: { method: "price", pct: 0, items: [] } }), { subtotal: 23_456_000, base: 23_456_000, stdPrice: 23_456_000, nonGlpPrice: 19_000_000 });
    expect(d?.amount).toBe(4_456_000);
  });
  it("별도 가격: 비GLP 표준가가 없거나 더 비싸면 그대로", () => {
    const r = rules({ nonGlp: { method: "price", pct: 0, items: [] } });
    expect(nonGlpDeduction(r, { subtotal: 100, base: 100, stdPrice: 100, nonGlpPrice: null })).toBeNull();
    expect(nonGlpDeduction(r, { subtotal: 100, base: 100, stdPrice: 100, nonGlpPrice: 120 })).toBeNull();
  });
});

describe("조정률", () => {
  it("줄 없이 기준가에 녹는다", () => {
    const t = testFromCatalog(row, rates);
    const raw = testLines(t);
    const r = testLines(t, rules({ adjust: { tox: 10, pk: 0, other: 0 } }));
    expect(r.total).toBe(raw.total + Math.round(raw.total * 0.1));
    expect(r.lines.length).toBe(raw.lines.length);
    expect(r.base + r.lines.reduce((a, l) => a + l.amount, 0)).toBe(r.total);
  });
  it("효력시험에는 쓰지 않는다", () => {
    expect(adjustAmount(rules({ adjust: { tox: 10, pk: 10, other: 10 } }), "pd", 1_000_000)).toEqual({ pct: 0, amount: 0 });
  });
});

describe("단수 정리", () => {
  it("버림과 반올림", () => {
    expect(roundWon(23_456_000, 100_000, "floor")).toBe(23_400_000);
    expect(roundWon(23_456_000, 100_000, "round")).toBe(23_500_000);
    expect(roundWon(23_456_000, 0, "floor")).toBe(23_456_000);
  });
  it("시험마다: 시험 금액이 정리되고 단수 정리 줄은 없다", () => {
    const x = docTotals(doc(rules({ round: { unit: 1_000_000, mode: "floor", at: "test" } })));
    expect(x.tests[0].total).toBe(23_000_000);
    expect(x.rounding).toBe(0);
    expect(x.supply).toBe(23_000_000);
  });
  it("공급가액에서: 할인 뒤에 한 번 정리한다", () => {
    const x = docTotals(doc(rules({ round: { unit: 100_000, mode: "floor", at: "total" } }), 50_000));
    expect(x.tests[0].total).toBe(23_456_000);
    expect(x.supply).toBe(23_400_000);
    expect(x.rounding).toBe(-6_000);
    expect(x.sum - x.discount + x.rounding).toBe(x.supply);
  });
});

describe("할인 한도", () => {
  it("넘으면 알리고 막지는 않는다", () => {
    const r = rules({ discountLimit: 10 });
    expect(overDiscountLimit(r, 1_000_000, 100_000)).toBe(false);
    expect(overDiscountLimit(r, 1_000_000, 100_001)).toBe(true);
    expect(overDiscountLimit(EMPTY_RULES, 1_000_000, 900_000)).toBe(false);
    const x = docTotals(doc(r, 5_000_000));
    expect(x.overLimit).toBe(true);
    expect(x.discount).toBe(5_000_000);
  });
});

describe("설정 화면 예시", () => {
  it("규칙이 없으면 표준가 그대로", () => {
    expect(ruleExample(EMPTY_RULES).supply).toBe(23_456_000);
  });
  it("별도 가격 + 조정률 + 단수 정리", () => {
    const e = ruleExample(rules({ nonGlp: { method: "price", pct: 0, items: [] }, adjust: { tox: 5, pk: 0, other: 0 }, round: { unit: 100_000, mode: "floor", at: "test" } }));
    // 19,000,000 × 1.05 = 19,950,000 → 10만 원 버림 = 19,900,000
    expect(e.supply).toBe(19_900_000);
    expect(e.steps.map((s) => s.label)).toEqual(["표준가 (GLP)", "비GLP 전환", "조정률 +5%", "단수 정리"]);
  });
});
