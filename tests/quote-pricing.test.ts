import { describe, expect, it } from "vitest";
import { DEFAULT_RULE, cleanPriceRows, cleanRule, priceKey, rulePreview, ruleChecks, toPricingRule } from "@/lib/quote-pricing";
import { priceRowFromDb, ruleFromDb } from "@/lib/quote-pricing-db";

describe("cleanPriceRows", () => {
  it("빈 줄은 버리고, 키를 만들고, 쉼표 금액을 받는다", () => {
    const { rows, errors } = cleanPriceRows([
      { quote_class: "tox", label: "시험군 추가", unit: "군", amount: "14,000,000" },
      { quote_class: "tox", label: "", unit: "", amount: "" },
      { quote_class: "tox", label: "시험군 추가", unit: "군", amount: 1 },
    ]);
    expect(errors).toEqual([]);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ key: "tox_시험군_추가", amount: 14_000_000, cost_part: null });
    expect(rows[1].key).toBe("tox_시험군_추가_2");
  });

  it("단위·금액이 없거나 분류가 틀리면 줄마다 알려 준다", () => {
    const { rows, errors } = cleanPriceRows([
      { quote_class: "tox", label: "특수염색", unit: "", amount: 1 },
      { quote_class: "tox", label: "TK 채혈", unit: "시점", amount: "abc" },
      { quote_class: "xx", label: "이상한 줄", unit: "건", amount: 1 },
    ]);
    expect(rows).toHaveLength(0);
    expect(errors).toHaveLength(3);
  });

  it("효력은 비용 구분이 있어야 하고, 다른 분류의 비용 구분은 지운다", () => {
    expect(cleanPriceRows([{ quote_class: "pd", label: "군 추가", unit: "군", amount: 1 }]).errors).toHaveLength(1);
    const ok = cleanPriceRows([
      { quote_class: "pd", label: "군 추가", unit: "군", amount: 1, cost_part: "cost_animal" },
      { quote_class: "tox", label: "동물 추가", unit: "마리", amount: 1, cost_part: "cost_animal" },
    ]);
    expect(ok.rows.map((r) => r.cost_part)).toEqual(["cost_animal", null]);
  });

  it("기존 키는 이름이 바뀌어도 그대로 둔다", () => {
    const { rows } = cleanPriceRows([{ id: "x", quote_class: "pk", key: "pk_검체", label: "검체 분석(LC-MS)", unit: "검체", amount: 50000 }]);
    expect(rows[0].key).toBe("pk_검체");
  });

  it("priceKey 는 기호를 밑줄로 바꾼다", () => {
    expect(priceKey("tox", "동물 추가(암·수)", new Set())).toBe("tox_동물_추가_암_수");
  });
});

describe("cleanRule", () => {
  it("기본값은 DB 기본값과 같다", () => {
    const { rule, errors } = cleanRule({});
    expect(errors).toEqual([]);
    expect(rule).toEqual(DEFAULT_RULE);
  });

  it("범위를 벗어난 비율은 오류로 알려 준다", () => {
    const { errors } = cleanRule({ nonglp_rate: 1, discount_limit: 1.5, vat_rate: -0.1, valid_days: 0 });
    expect(errors).toHaveLength(4);
  });

  it("항목 차감인데 고른 항목이 없으면 알려 준다", () => {
    expect(cleanRule({ nonglp_method: "items" }).errors).toHaveLength(1);
    expect(cleanRule({ nonglp_method: "items", nonglp_deduct_keys: ["qa", "qa", " "] }).rule.nonglp_deduct_keys).toEqual(["qa"]);
  });

  it("조정률 0은 빼고, 빈 결제 조건은 null 로 둔다", () => {
    const { rule } = cleanRule({ adjust: { tox: 0.05, pk: 0, pd: "" }, pay_terms: "  ", valid_days: "60" });
    expect(rule.adjust).toEqual({ tox: 0.05 });
    expect(rule.pay_terms).toBeNull();
    expect(rule.valid_days).toBe(60);
  });
});

describe("DB 변환", () => {
  it("행이 없으면 기본 규칙", () => {
    expect(ruleFromDb(null)).toEqual(DEFAULT_RULE);
  });
  it("numeric 이 문자열로 와도 숫자로 읽는다", () => {
    const r = ruleFromDb({ nonglp_method: "rate", nonglp_rate: "0.1500", discount_limit: "0.1", round_unit: "100000", vat_rate: "0.1", adjust: { tox: "0.05", bad: 1 } });
    expect(r).toMatchObject({ nonglp_rate: 0.15, discount_limit: 0.1, round_unit: 100000, adjust: { tox: 0.05 } });
  });
  it("분류가 틀린 단가 행은 버린다", () => {
    expect(priceRowFromDb({ id: "1", quote_class: "zz", key: "k", label: "l", unit: "u", amount: 1 })).toBeNull();
    expect(priceRowFromDb({ id: "1", quote_class: "pd", key: "k", label: "l", unit: "u", amount: "1000", cost_part: "nope" })).toMatchObject({ amount: 1000, cost_part: null });
  });
});

describe("규칙 미리보기", () => {
  it("정률 15% 차감, 합계 10만 원 버림", () => {
    const pv = rulePreview({ ...DEFAULT_RULE, nonglp_rate: 0.15, round_unit: 100_000 });
    expect(pv.steps.map((s) => s.after)).toEqual([100_000_000, 85_000_000]);
    expect(pv.total).toBe(85_000_000);
    expect(pv.vat).toBe(8_500_000);
  });

  it("항목 차감은 고른 항목 이름으로 보여 주고, 단가표 독성 첫 줄을 1개 더한다", () => {
    const pv = rulePreview(
      { ...DEFAULT_RULE, nonglp_method: "items", nonglp_deduct_keys: ["qa"], discount_limit: 0.1, round_unit: 1_000_000 },
      [{ id: "a", quote_class: "tox", key: "tox_g", label: "시험군 추가", unit: "군", amount: 14_000_000, cost_part: null, note: null }],
      { qa: "QA 점검" },
    );
    expect(pv.steps.map((s) => s.label)).toEqual(["표준 가격", "시험군 추가 +1군", "비GLP 전환 (QA 점검 차감)", "할인 10%", "절사 (100만 원 단위)"]);
    expect(pv.total).toBe(98_000_000);
  });

  it("ruleChecks 는 기본 규칙의 빈칸을 알려 준다", () => {
    expect(ruleChecks(DEFAULT_RULE)).toHaveLength(2);
    expect(toPricingRule({ ...DEFAULT_RULE, nonglp_method: "separate" }).nonGlp).toEqual({ kind: "separate" });
  });
});
