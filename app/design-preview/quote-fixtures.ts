import type { StudyQuote } from "@/lib/quote-studies";
import { DEFAULT_RULE, type PriceRow, type RuleForm } from "@/lib/quote-pricing";
import { defaultEndpoints } from "@/lib/quote-studies";

/** 견적서 툴 예시 화면용 표준 시험 (실제 기관·금액이 아닌 설계 예) */
export const QUOTE_STUDIES: StudyQuote[] = [
  {
    id: "00000000-0000-4000-8000-000000000001", item_key: "일반독성/반복투여 독성", category: "일반독성", item: "반복투여 독성",
    variant: "SD rat · 경구 · 4주 반복", design: "SD rat · 경구 · 대조 1 + 시험 3군 · 암수 각 10 · 회복 2주 (+5/성)", weeks: 16, available: true,
    quote_class: null, std_price: 98_000_000, std_price_glp: true, nonglp_price: null,
    price_parts: [
      { key: "animal", label: "동물비", amount: 12_000_000 },
      { key: "dosing", label: "투여·관찰", amount: 26_000_000 },
      { key: "analysis", label: "임상병리 분석", amount: 18_000_000 },
      { key: "path", label: "병리", amount: 22_000_000 },
      { key: "report", label: "보고서", amount: 10_000_000 },
      { key: "qa", label: "QA 점검", amount: 6_000_000 },
      { key: "archive", label: "GLP 자료보관", amount: 4_000_000 },
    ],
    endpoints: defaultEndpoints("tox").map((e) => (e.label === "안과검사" ? { ...e, on: false } : e)),
    detail: "시험물질을 4주간 매일 경구 투여하고 2주 회복기간을 둡니다.",
  },
  {
    id: "00000000-0000-4000-8000-000000000002", item_key: "유전독성/복귀돌연변이", category: "유전독성", item: "복귀돌연변이",
    variant: "균주 5종 · 시험관 · 표준", design: "", weeks: 6, available: true,
    quote_class: null, std_price: 9_500_000, std_price_glp: true, nonglp_price: 7_000_000,
    price_parts: [], endpoints: [], detail: null,
  },
  {
    id: "00000000-0000-4000-8000-000000000003", item_key: "PK/TK/ADME·생체시료분석/단회 PK", category: "PK/TK/ADME·생체시료분석", item: "단회 PK",
    variant: "SD rat · 정맥 · LC-MS/MS", design: "SD rat · 정맥 · 시점 8개", weeks: 5, available: true,
    quote_class: null, std_price: null, std_price_glp: false, nonglp_price: null,
    price_parts: [], endpoints: [], detail: null,
  },
  {
    id: "00000000-0000-4000-8000-000000000004", item_key: "효력시험(약효)/염증 모델", category: "효력시험(약효)", item: "염증 모델",
    variant: "C57BL/6 · 경구 · 유도 모델", design: "C57BL/6 · 대조 2 + 시험 3군 · 군당 10", weeks: 10, available: true,
    quote_class: null, std_price: 42_000_000, std_price_glp: false, nonglp_price: null,
    price_parts: [
      { key: "cost_animal", label: "동물·모델 유도", amount: 9_000_000 },
      { key: "cost_dosing", label: "투여·관찰", amount: 11_000_000 },
      { key: "cost_eval", label: "평가·분석", amount: 12_000_000 },
      { key: "cost_path", label: "병리", amount: 6_000_000 },
      { key: "cost_report", label: "보고서·통계", amount: 3_000_000 },
    ],
    endpoints: defaultEndpoints("pd"), detail: null,
  },
];

/** 단가표 예시 (설계 예. 금액은 화면 검토용 숫자) */
export const QUOTE_PRICE_TABLE: PriceRow[] = [
  { id: "00000000-0000-4000-8000-000000000101", quote_class: "tox", key: "tox_시험군_추가", label: "시험군 추가", unit: "군", amount: 14_000_000, cost_part: null, note: null },
  { id: "00000000-0000-4000-8000-000000000102", quote_class: "tox", key: "tox_동물_추가", label: "동물 추가", unit: "마리(암·수 각)", amount: 450_000, cost_part: null, note: null },
  { id: "00000000-0000-4000-8000-000000000103", quote_class: "tox", key: "tox_특수염색", label: "특수염색", unit: "장기", amount: 800_000, cost_part: null, note: null },
  { id: "00000000-0000-4000-8000-000000000104", quote_class: "tox", key: "tox_TK_채혈", label: "TK 채혈", unit: "시점", amount: 1_200_000, cost_part: null, note: null },
  { id: "00000000-0000-4000-8000-000000000111", quote_class: "pd", key: "pd_군_추가", label: "군 추가", unit: "군", amount: 6_000_000, cost_part: "cost_animal", note: null },
  { id: "00000000-0000-4000-8000-000000000112", quote_class: "pd", key: "pd_평가_지표_추가", label: "평가 지표 추가", unit: "항목", amount: 2_500_000, cost_part: "cost_eval", note: null },
];

/** 계산 규칙 예시: 항목 차감 방식, 할인 한도 10%, 합계에서 10만 원 버림 */
export const QUOTE_RULE: RuleForm = {
  ...DEFAULT_RULE,
  nonglp_method: "items",
  nonglp_deduct_keys: ["qa", "archive"],
  discount_limit: 0.1,
  round_unit: 100_000,
  pay_terms: "착수금 30%, 중도금 40%, 잔금 30%",
};

export const QUOTE_PART_OPTIONS = [
  { key: "qa", label: "QA 점검" },
  { key: "archive", label: "GLP 자료보관" },
  { key: "report", label: "보고서" },
  { key: "path", label: "병리" },
];
