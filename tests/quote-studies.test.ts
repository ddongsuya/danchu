import { describe, expect, it } from "vitest";
import { cleanStudyPatch, classOf, defaultEndpoints, partsTotal, studyChecks, studyReady, toStandardStudy, type StudyQuote } from "@/lib/quote-studies";
import { studyFromDb } from "@/lib/quote-studies-db";

const base: StudyQuote = {
  id: "s1", item_key: "일반독성/반복투여 독성", category: "일반독성", item: "반복투여 독성", variant: "", design: "", weeks: 16, available: true,
  quote_class: null, std_price: 1000, std_price_glp: true, nonglp_price: null, price_parts: [], endpoints: [], detail: null,
};

describe("cleanStudyPatch", () => {
  it("쉼표가 든 금액과 빈 줄을 정리한다", () => {
    const { patch, errors } = cleanStudyPatch({
      std_price: "1,200,000", nonglp_price: "", std_price_glp: true,
      price_parts: [{ label: "동물비", amount: "200,000" }, { label: "", amount: 0 }, { label: "병리", amount: 1_000_000 }],
      endpoints: [{ label: "체중" }, { label: "" }, { label: "체중", on: false }],
      detail: "  설명  ",
    });
    expect(errors).toEqual([]);
    expect(patch.std_price).toBe(1_200_000);
    expect(patch.nonglp_price).toBeNull();
    expect(patch.price_parts.map((p) => p.amount)).toEqual([200_000, 1_000_000]);
    expect(patch.endpoints).toHaveLength(2);
    expect(new Set(patch.endpoints.map((e) => e.key)).size).toBe(2);
    expect(patch.endpoints[1].on).toBe(false);
    expect(patch.detail).toBe("설명");
  });

  it("틀린 값은 오류로 돌려준다", () => {
    const { errors } = cleanStudyPatch({ quote_class: "xx", std_price: "-1", nonglp_price: "abc", price_parts: [{ label: "", amount: 5 }, { label: "QA", amount: "x" }] });
    expect(errors).toHaveLength(5);
  });

  it("14자리 금액은 받지 않는다", () => {
    expect(cleanStudyPatch({ std_price: "12345678901234" }).errors).toHaveLength(1);
  });

  it("분류를 비우면 대분류로 정한다", () => {
    const { patch } = cleanStudyPatch({ quote_class: "" });
    expect(patch.quote_class).toBeNull();
    expect(classOf({ ...base, ...patch })).toBe("tox");
    expect(classOf({ ...base, quote_class: "pd" })).toBe("pd");
  });
});

describe("studyChecks", () => {
  it("표준 가격이 없으면 알린다", () => {
    expect(studyReady({ std_price: null })).toBe(false);
    expect(studyChecks({ ...base, std_price: null })[0]).toContain("표준 가격이 비어");
  });
  it("가격 구성 합계가 다르면 알린다", () => {
    const parts = [{ key: "a", label: "a", amount: 400 }, { key: "b", label: "b", amount: 500 }];
    expect(partsTotal(parts)).toBe(900);
    expect(studyChecks({ ...base, price_parts: parts }).join()).toContain("합계");
    expect(studyChecks({ ...base, price_parts: [...parts, { key: "c", label: "c", amount: 100 }] })).toEqual([]);
  });
  it("비GLP 가격이 GLP 가격보다 높으면 알린다", () => {
    expect(studyChecks({ ...base, nonglp_price: 2000 }).join()).toContain("높습니다");
  });
});

describe("toStandardStudy", () => {
  it("표준 가격이 없으면 null", () => {
    expect(toStandardStudy({ ...base, std_price: null })).toBeNull();
  });
  it("비GLP 기준이면 비GLP 가격을 넘기지 않는다", () => {
    expect(toStandardStudy({ ...base, std_price_glp: false, nonglp_price: 500 })?.nonGlpPrice).toBeUndefined();
    expect(toStandardStudy({ ...base, nonglp_price: 700 })).toMatchObject({ quoteClass: "tox", glp: true, basePrice: 1000, nonGlpPrice: 700 });
  });
});

describe("studyFromDb", () => {
  it("DB 행을 화면 모양으로 바꾼다", () => {
    const s = studyFromDb({
      id: "x", item_key: "k", category: "효력시험(약효)", item: "염증 모델", species: ["C57BL/6"], route: "경구", method: null,
      available: true, quote_class: "zz", std_price: 10, std_price_glp: false, nonglp_price: null,
      price_parts: [{ label: "병리", amount: 3 }, { bad: 1 }], endpoints: [{ label: "체중", on: false }, 7], detail: null, weeks: 4,
    });
    expect(s.quote_class).toBeNull();
    expect(classOf(s)).toBe("pd");
    expect(s.price_parts).toEqual([{ key: "p1", label: "병리", amount: 3 }]);
    expect(s.endpoints).toEqual([{ key: "e1", label: "체중", on: false }]);
    expect(s.variant).toContain("C57BL/6");
  });
  it("설계 예 평가항목은 모두 켜져 있다", () => {
    expect(defaultEndpoints("tox").every((e) => e.on)).toBe(true);
  });
});
