import { describe, expect, it } from "vitest";
import { calcLine, calcQuote, quoteClassOf, applyRounding, type PricingRule, type PriceTableRow, type StandardStudy } from "@/lib/quote-calc";

/* 명세서 v0.2 §6 예시. 금액은 계산 순서를 보이기 위한 숫자이고 실제 단가가 아니다. */
const rat4w: StandardStudy = {
  id: "s1",
  name: "랫드 4주 반복 경구투여",
  quoteClass: "tox",
  glp: true,
  basePrice: 120_000_000,
  nonGlpPrice: 100_000_000,
  components: [
    { key: "qa", label: "QA 점검", amount: 8_000_000 },
    { key: "archive", label: "GLP 자료보관", amount: 2_000_000 },
    { key: "path", label: "병리", amount: 30_000_000 },
  ],
};
const table: PriceTableRow[] = [
  { key: "group_rat4w", label: "시험군 추가", unit: "군", amount: 18_000_000 },
  { key: "special_stain", label: "특수염색", unit: "장기", amount: 1_500_000 },
];
const changes = [
  { key: "group_rat4w", qty: 1 },
  { key: "special_stain", qty: 2 },
];
const base = (over: Partial<PricingRule> = {}): PricingRule => ({
  nonGlp: { kind: "rate", rate: 0.2 },
  discountLimit: 0.1,
  rounding: { unit: 1_000_000, mode: "floor", at: "line" },
  ...over,
});

describe("견적 계산 순서", () => {
  it("정률 차감: 141,000,000 → 20% 차감 112,800,000 → 100만 원 버림 112,000,000", () => {
    const r = calcLine({ study: rat4w, wantGlp: false, changes }, table, base());
    expect(r.steps.map((s) => s.after)).toEqual([120_000_000, 138_000_000, 141_000_000, 112_800_000, 112_000_000]);
    expect(r.amount).toBe(112_000_000);
    expect(r.glp).toBe(false);
    expect(r.checks).toEqual([]);
  });

  it("항목 차감: QA 점검·GLP 자료보관을 빼서 131,000,000", () => {
    const r = calcLine({ study: rat4w, wantGlp: false, changes }, table, base({ nonGlp: { kind: "items", deductKeys: ["qa", "archive"] } }));
    expect(r.amount).toBe(131_000_000);
    expect(r.steps.at(-1)?.label).toContain("QA 점검");
  });

  it("별도 가격: 비GLP 표준 가격에서 시작해 설계 변경을 더한다", () => {
    const r = calcLine({ study: rat4w, wantGlp: false, changes }, table, base({ nonGlp: { kind: "separate" } }));
    expect(r.steps[0].label).toBe("비GLP 표준 가격");
    expect(r.amount).toBe(121_000_000);
  });

  it("별도 가격인데 비GLP 가격이 없으면 GLP 가격으로 계산하고 확인 필요를 붙인다", () => {
    const r = calcLine({ study: { ...rat4w, nonGlpPrice: null }, wantGlp: false }, table, base({ nonGlp: { kind: "separate" } }));
    expect(r.amount).toBe(120_000_000);
    expect(r.checks[0]).toContain("비GLP 표준 가격");
  });

  it("GLP 요청이면 비GLP 전환을 하지 않는다", () => {
    const r = calcLine({ study: rat4w, wantGlp: true, changes }, table, base());
    expect(r.amount).toBe(141_000_000);
    expect(r.glp).toBe(true);
  });

  it("조정률은 비GLP 전환 뒤, 할인은 조정률 뒤에 적용한다", () => {
    const r = calcLine({ study: rat4w, wantGlp: false, discount: 0.05 }, table, base({ adjust: { tox: 0.1 }, rounding: { unit: 1, mode: "floor", at: "line" } }));
    // 120,000,000 × 0.8 = 96,000,000 → ×1.1 = 105,600,000 → ×0.95 = 100,320,000
    expect(r.steps.map((s) => s.label)).toEqual(["표준 가격", "비GLP 전환 (20% 차감)", "조정률 +10%", "할인 5%"]);
    expect(r.amount).toBe(100_320_000);
  });

  it("할인 한도를 넘으면 계산은 하되 내부 확인 필요를 표시한다", () => {
    const r = calcLine({ study: rat4w, wantGlp: true, discount: 0.15 }, table, base());
    expect(r.amount).toBe(102_000_000);
    expect(r.checks.some((c) => c.includes("한도"))).toBe(true);
  });

  it("단가표에 없는 항목은 건너뛰고 알려 준다", () => {
    const r = calcLine({ study: rat4w, wantGlp: true, changes: [{ key: "none", qty: 1 }] }, table, base());
    expect(r.amount).toBe(120_000_000);
    expect(r.checks[0]).toContain("단가표에 없는 항목");
  });

  it("수동 조정은 계산 내역을 남기고 금액만 바꾼다", () => {
    const r = calcLine({ study: rat4w, wantGlp: true, manualAmount: 115_000_000 }, table, base());
    expect(r.manual).toBe(true);
    expect(r.amount).toBe(115_000_000);
    expect(r.steps.map((s) => s.label)).toEqual(["표준 가격", "수동 조정"]);
    expect(r.checks).toContain("수동 조정 사유를 적어 주세요");
  });
});

describe("견적서 합계", () => {
  it("합계 절사는 행 합계에서 한 번만 하고 VAT는 따로 표기한다", () => {
    const rule = base({ rounding: { unit: 1_000_000, mode: "floor", at: "total" } });
    const q = calcQuote(
      [
        { study: rat4w, wantGlp: false, changes },
        { study: { ...rat4w, id: "s2", basePrice: 10_500_000 }, wantGlp: true },
      ],
      table,
      rule,
    );
    expect(q.subtotal).toBe(112_800_000 + 10_500_000);
    expect(q.total).toBe(123_000_000);
    expect(q.vat).toBe(12_300_000);
  });
});

describe("분류와 절사", () => {
  it("요청서 대분류를 4대 분류로 나눈다", () => {
    expect(quoteClassOf("안전성약리")).toBe("tox");
    expect(quoteClassOf("PK/TK/ADME·생체시료분석")).toBe("pk");
    expect(quoteClassOf("효력시험(약효)")).toBe("pd");
    expect(quoteClassOf("조제물분석")).toBe("other");
    expect(quoteClassOf("모르는 분류")).toBe("other");
  });
  it("절사 방식", () => {
    expect(applyRounding(112_850_000, { unit: 100_000, mode: "floor", at: "line" })).toBe(112_800_000);
    expect(applyRounding(112_850_000, { unit: 100_000, mode: "round", at: "line" })).toBe(112_900_000);
    expect(applyRounding(112_810_000, { unit: 100_000, mode: "ceil", at: "line" })).toBe(112_900_000);
  });
});
