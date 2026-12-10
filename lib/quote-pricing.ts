/**
 * 견적서 툴 단가표와 계산 규칙 (명세서 v0.2 §4-3, §4-4).
 *
 * 단가표는 표준 설계에서 바뀌는 부분(시험군 추가, 특수염색, 검체 추가 등)의 단위 금액이고,
 * 계산 규칙은 비GLP 전환 방식, 분류별 조정률, 할인 한도, 절사, VAT 이다. 계산 순서는 고정이라 여기서 정하지 않는다.
 * 이 파일은 화면·API 가 같이 쓰는 순수 함수만 둔다. 금액과 비율은 기관이 정하며, 아래 목록은 처음 채울 때 쓰는 설계 예다.
 */
import { calcQuote, type CalcStep, type PriceTableRow, type PricingRule, type QuoteClass, type StandardStudy } from "./quote-calc";

export type CostPart = "cost_animal" | "cost_dosing" | "cost_eval" | "cost_path" | "cost_report";

/** 효력 비용 구분 5개 (회신 화면과 같은 이름) */
export const COST_PARTS: { key: CostPart; label: string }[] = [
  { key: "cost_animal", label: "동물·모델 유도" },
  { key: "cost_dosing", label: "투여·관찰" },
  { key: "cost_eval", label: "평가·분석" },
  { key: "cost_path", label: "병리" },
  { key: "cost_report", label: "보고서·통계" },
];

/** 화면이 다루는 단가표 한 줄 */
export type PriceRow = {
  /** DB id. 새 줄은 "new-" 로 시작한다 */
  id: string;
  quote_class: QuoteClass;
  key: string;
  label: string;
  unit: string;
  amount: number | null;
  cost_part: CostPart | null;
  note: string | null;
};

/** 화면이 다루는 계산 규칙 (비율은 0~1) */
export type RuleForm = {
  nonglp_method: "rate" | "items" | "separate";
  nonglp_rate: number;
  nonglp_deduct_keys: string[];
  adjust: Partial<Record<QuoteClass, number>>;
  discount_limit: number;
  round_unit: number;
  round_mode: "floor" | "round" | "ceil";
  round_at: "line" | "total";
  vat_rate: number;
  pay_terms: string | null;
  valid_days: number | null;
};

/** DB 기본값과 같다 (0027) */
export const DEFAULT_RULE: RuleForm = {
  nonglp_method: "rate",
  nonglp_rate: 0,
  nonglp_deduct_keys: [],
  adjust: {},
  discount_limit: 0,
  round_unit: 1,
  round_mode: "floor",
  round_at: "total",
  vat_rate: 0.1,
  pay_terms: null,
  valid_days: null,
};

export const ROUND_UNITS: { value: number; label: string }[] = [
  { value: 1, label: "절사 안 함" },
  { value: 10_000, label: "1만 원" },
  { value: 100_000, label: "10만 원" },
  { value: 1_000_000, label: "100만 원" },
];

export const NONGLP_METHODS: { value: RuleForm["nonglp_method"]; label: string; help: string }[] = [
  { value: "rate", label: "정률 차감", help: "GLP 금액에서 정한 비율만큼 뺍니다." },
  { value: "items", label: "항목 차감", help: "표준 시험의 가격 구성 중 고른 항목(QA 점검 등)을 뺍니다." },
  { value: "separate", label: "별도 가격", help: "표준 시험마다 적어 둔 비GLP 가격을 씁니다." },
];

/** 분류별 단가표 설계 예. 처음 채울 때만 쓰고 금액은 비워 둔다 */
export const PRICE_EXAMPLES: Record<QuoteClass, { label: string; unit: string; cost_part?: CostPart }[]> = {
  tox: [
    { label: "시험군 추가", unit: "군" },
    { label: "동물 추가", unit: "마리(암·수 각)" },
    { label: "회복군 추가", unit: "군" },
    { label: "특수염색", unit: "장기" },
    { label: "TK 채혈", unit: "시점" },
  ],
  pk: [
    { label: "검체 분석", unit: "검체" },
    { label: "채혈 시점 추가", unit: "시점" },
    { label: "분석법 검증", unit: "건" },
  ],
  pd: [
    { label: "군 추가", unit: "군", cost_part: "cost_animal" },
    { label: "투여 기간 연장", unit: "주", cost_part: "cost_dosing" },
    { label: "평가 지표 추가", unit: "항목", cost_part: "cost_eval" },
    { label: "병리 장기 추가", unit: "장기", cost_part: "cost_path" },
  ],
  other: [
    { label: "분석 항목 추가", unit: "항목" },
    { label: "분석 회차 추가", unit: "회" },
  ],
};

export const isNewRowId = (id: string) => !/^[0-9a-f-]{36}$/.test(id);

const MAX_PRICE = 1e13 - 1;
const price = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const s = typeof v === "string" ? v.replace(/,/g, "") : v;
  const n = typeof s === "number" ? s : typeof s === "string" && /^\d{1,13}$/.test(s) ? Number(s) : NaN;
  return Number.isFinite(n) && n >= 0 && n <= MAX_PRICE ? Math.round(n) : NaN;
};
const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const CLASSES: QuoteClass[] = ["tox", "pk", "pd", "other"];
const PARTS = COST_PARTS.map((p) => p.key);

/** 단가표 키. 이름에서 만들고 기관 안에서 겹치지 않게 한다 */
export function priceKey(cls: QuoteClass, label: string, taken: Set<string>): string {
  const base = `${cls}_${label.replace(/[^\p{L}\p{N}]+/gu, "_").replace(/^_+|_+$/g, "")}`.slice(0, 60) || `${cls}_item`;
  let key = base;
  for (let i = 2; taken.has(key); i++) key = `${base}_${i}`;
  return key;
}

/** 단가표 입력 정리. 이름과 단위가 빈 줄은 버리고, 틀린 줄은 errors 로 돌려준다 */
export function cleanPriceRows(raw: unknown): { rows: PriceRow[]; errors: string[] } {
  const errors: string[] = [];
  const rows: PriceRow[] = [];
  const taken = new Set<string>();
  if (!Array.isArray(raw)) return { rows, errors: ["저장할 단가표가 없습니다."] };
  (raw as unknown[]).slice(0, 300).forEach((r) => {
    const o = r && typeof r === "object" ? (r as Record<string, unknown>) : {};
    const label = text(o.label, 80);
    const unit = text(o.unit, 20);
    const amount = price(o.amount);
    if (!label && !unit && (amount == null || amount === 0)) return;
    const cls = CLASSES.includes(o.quote_class as QuoteClass) ? (o.quote_class as QuoteClass) : null;
    const name = label || "이름 없는 줄";
    if (!cls) { errors.push(`"${name}"의 분류가 올바르지 않습니다.`); return; }
    if (!label) { errors.push(`${unit || "단위"} 줄의 이름을 적어 주세요.`); return; }
    if (!unit) { errors.push(`"${label}"의 단위를 적어 주세요.`); return; }
    if (amount == null || Number.isNaN(amount)) { errors.push(`"${label}"의 금액을 0 이상의 숫자로 적어 주세요.`); return; }
    const cp = o.cost_part;
    const cost_part = cls === "pd" && PARTS.includes(cp as CostPart) ? (cp as CostPart) : null;
    if (cls === "pd" && !cost_part) { errors.push(`"${label}"이 쌓일 비용 구분을 골라 주세요.`); return; }
    let key = text(o.key, 60);
    if (!key || taken.has(key)) key = priceKey(cls, label, taken);
    taken.add(key);
    const id = typeof o.id === "string" && o.id ? o.id : `new-${rows.length + 1}`;
    rows.push({ id, quote_class: cls, key, label, unit, amount, cost_part, note: text(o.note, 300) || null });
  });
  return { rows, errors };
}

const ratio = (v: unknown, max: number): number | null => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
  return Number.isFinite(n) && n >= 0 && n <= max ? Math.round(n * 10000) / 10000 : null;
};

/** 계산 규칙 입력 정리 */
export function cleanRule(raw: unknown): { rule: RuleForm; errors: string[] } {
  const r = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const errors: string[] = [];
  const method = ["rate", "items", "separate"].includes(String(r.nonglp_method)) ? (r.nonglp_method as RuleForm["nonglp_method"]) : "rate";

  const rate = ratio(r.nonglp_rate ?? 0, 0.9999);
  if (rate == null) errors.push("비GLP 차감 비율은 0%에서 100% 미만으로 적어 주세요.");
  const keys = Array.isArray(r.nonglp_deduct_keys) ? [...new Set((r.nonglp_deduct_keys as unknown[]).filter((x): x is string => typeof x === "string" && !!x.trim()).map((x) => x.trim().slice(0, 60)))].slice(0, 30) : [];
  if (method === "items" && keys.length === 0) errors.push("항목 차감 방식이면 뺄 항목을 하나 이상 골라 주세요.");

  const adjust: Partial<Record<QuoteClass, number>> = {};
  const a = r.adjust && typeof r.adjust === "object" ? (r.adjust as Record<string, unknown>) : {};
  for (const c of CLASSES) {
    if (a[c] === undefined || a[c] === null || a[c] === "") continue;
    const n = typeof a[c] === "number" ? (a[c] as number) : Number(a[c]);
    if (!Number.isFinite(n) || n <= -1 || n > 1) { errors.push("분류별 조정률은 -100% 초과 100% 이하로 적어 주세요."); continue; }
    if (n !== 0) adjust[c] = Math.round(n * 10000) / 10000;
  }

  const limit = ratio(r.discount_limit ?? 0, 1);
  if (limit == null) errors.push("할인 한도는 0%에서 100% 사이로 적어 주세요.");
  const unit = Number(r.round_unit ?? 1);
  const round_unit = Number.isInteger(unit) && unit >= 1 && unit <= 100_000_000 ? unit : 1;
  if (round_unit !== unit) errors.push("절사 단위가 올바르지 않습니다.");
  const vat = ratio(r.vat_rate ?? 0.1, 0.9999);
  if (vat == null) errors.push("VAT율은 0%에서 100% 미만으로 적어 주세요.");
  const vd = r.valid_days === null || r.valid_days === undefined || r.valid_days === "" ? null : Number(r.valid_days);
  if (vd != null && !(Number.isInteger(vd) && vd > 0 && vd <= 3650)) errors.push("유효기간은 1일 이상의 정수로 적어 주세요.");

  return {
    rule: {
      nonglp_method: method,
      nonglp_rate: rate ?? 0,
      nonglp_deduct_keys: keys,
      adjust,
      discount_limit: limit ?? 0,
      round_unit,
      round_mode: ["floor", "round", "ceil"].includes(String(r.round_mode)) ? (r.round_mode as RuleForm["round_mode"]) : "floor",
      round_at: r.round_at === "line" ? "line" : "total",
      vat_rate: vat ?? 0.1,
      pay_terms: text(r.pay_terms, 200) || null,
      valid_days: vd != null && Number.isInteger(vd) && vd > 0 && vd <= 3650 ? vd : null,
    },
    errors,
  };
}

/** 계산 엔진이 받는 모양으로 */
export function toPricingRule(r: RuleForm): PricingRule {
  return {
    nonGlp: r.nonglp_method === "items" ? { kind: "items", deductKeys: r.nonglp_deduct_keys } : r.nonglp_method === "separate" ? { kind: "separate" } : { kind: "rate", rate: r.nonglp_rate },
    adjust: r.adjust,
    discountLimit: r.discount_limit,
    rounding: { unit: r.round_unit, mode: r.round_mode, at: r.round_at },
    vatRate: r.vat_rate,
  };
}

export function toPriceTable(rows: PriceRow[]): PriceTableRow[] {
  return rows.filter((r) => r.amount != null).map((r) => ({ key: r.key, label: r.label, unit: r.unit, amount: r.amount ?? 0 }));
}

/** 화면에 띄울 확인 표시 */
export function ruleChecks(r: RuleForm): string[] {
  const out: string[] = [];
  if (r.nonglp_method === "rate" && r.nonglp_rate === 0) out.push("정률 차감 비율이 0%라 비GLP 요청도 GLP와 같은 금액이 됩니다.");
  if (r.discount_limit === 0) out.push("할인 한도가 0%라 견적서에서 할인하면 모두 내부 확인 필요로 표시됩니다.");
  return out;
}

/**
 * 규칙 미리보기: 예시 시험 한 건(독성, GLP 표준 가격 1억 원)을 비GLP로 요청받았을 때의 계산 단계.
 * 화면에서 "이 규칙이면 이렇게 계산된다"를 보이는 용도라 금액은 예시 숫자다.
 * 단가표에 독성 줄이 있으면 첫 줄 1개 추가를 넣고, 할인 한도가 있으면 한도만큼 할인한다.
 */
export function rulePreview(r: RuleForm, table: PriceRow[] = [], partLabels: Record<string, string> = {}) {
  const deductKeys = r.nonglp_method === "items" ? r.nonglp_deduct_keys : [];
  const components = deductKeys.length
    ? deductKeys.map((k) => ({ key: k, label: partLabels[k] ?? k, amount: 5_000_000 }))
    : [{ key: "qa", label: "QA 점검", amount: 6_000_000 }];
  const study: StandardStudy = { id: "preview", name: "예시 시험", quoteClass: "tox", glp: true, basePrice: 100_000_000, nonGlpPrice: 85_000_000, components };
  const extra = table.find((x) => x.quote_class === "tox" && x.amount);
  const res = calcQuote(
    [{ study, wantGlp: false, changes: extra ? [{ key: extra.key, qty: 1 }] : [], discount: r.discount_limit > 0 ? r.discount_limit : 0 }],
    toPriceTable(table),
    toPricingRule(r),
  );
  const line = res.lines[0];
  const steps: CalcStep[] = [...line.steps, ...res.steps.slice(1)];
  return { steps, total: res.total, vat: res.vat, checks: line.checks };
}
