/**
 * 견적서 툴 계산 엔진 (명세서 v0.2 §4-4, §6).
 *
 * 기관이 등록한 표준 시험 가격에서 출발해, 설계 변경·추가 항목·비GLP 전환·조정률·할인·절사를
 * 정해진 순서로 적용한다. 순서는 고정이다 (2026-12-10 결정):
 *   표준 가격 → 설계 변경·추가 항목 → 비GLP 전환 → 조정률 → 할인 → 절사
 * VAT는 별도로 표기하고 금액에 넣지 않는다.
 *
 * 계산 규칙(비GLP 전환 방식, 조정률, 할인 한도, 절사)은 기관마다 다르다. 단추가 정하지 않고 기관이 고른다.
 * 비GLP 전환은 세 방식(정률 차감, 구성 항목 차감, 별도 가격)을 모두 제공하고 기관이 하나를 고른다.
 * 모든 단계는 steps 로 남겨, 나중에 "왜 이 금액인지"를 그대로 다시 보여 줄 수 있게 한다.
 * DB·화면과 무관한 순수 함수만 둔다.
 */
import type { Cat } from "./rfq-schema";

/** 견적 4대 분류 */
export type QuoteClass = "tox" | "pk" | "pd" | "other";

export const QUOTE_CLASS_LABEL: Record<QuoteClass, string> = {
  tox: "독성(Tox)",
  pk: "PK",
  pd: "효력(PD)",
  other: "기타 분석",
};

/** 요청서 대분류 → 4대 분류. 명세서 §2의 매핑 (안전성약리는 Tox, TK는 PK). */
const CLASS_OF: Record<Cat, QuoteClass> = {
  일반독성: "tox",
  "발암성·종양원성": "tox",
  유전독성: "tox",
  생식발생독성: "tox",
  "항원성·면역독성": "tox",
  국소독성: "tox",
  국소내성: "tox",
  안전성약리: "tox",
  동물대체시험: "tox",
  환경유해성: "tox",
  "의료기기 생물학적 안전성": "tox",
  "PK/TK/ADME·생체시료분석": "pk",
  "효력시험(약효)": "pd",
  조제물분석: "other",
  "기타(임상병리·조직병리 등)": "other",
};

export function quoteClassOf(category: string): QuoteClass {
  return CLASS_OF[category as Cat] ?? "other";
}

/** 표준 가격의 구성 항목 (동물비, 병리, QA 점검 등). 항목 차감 방식의 비GLP 전환에 쓴다. */
export type PriceComponent = { key: string; label: string; amount: number };

/** 기관이 등록한 표준 시험 (계산에 필요한 부분만) */
export type StandardStudy = {
  id: string;
  name: string;
  quoteClass: QuoteClass;
  /** 표준 가격이 GLP 기준인지. false면 비GLP 전용 시험으로 본다 */
  glp: boolean;
  /** 표준 설계 + 기본 평가항목 기준 금액 (원, VAT 별도) */
  basePrice: number;
  /** 별도 가격 방식에서 쓰는 비GLP 표준 가격 */
  nonGlpPrice?: number | null;
  components?: PriceComponent[];
};

/** 단가표 한 줄. unit은 표시용 (군, 마리, 장기, 검체, 건 등) */
export type PriceTableRow = { key: string; label: string; unit: string; amount: number };

export type NonGlpMethod =
  | { kind: "rate"; rate: number } // 소계 × (1 − rate). rate는 0~1
  | { kind: "items"; deductKeys: string[] } // 표준 가격 구성 항목 중 지정한 것을 뺀다
  | { kind: "separate" }; // 비GLP 표준 가격을 따로 등록해 쓴다

export type Rounding = {
  /** 절사 단위 (원). 1이면 절사하지 않음 */
  unit: number;
  mode: "floor" | "round" | "ceil";
  /** 행마다 절사할지, 합계에서 한 번 절사할지 */
  at: "line" | "total";
};

/** 기관별 계산 규칙 */
export type PricingRule = {
  nonGlp: NonGlpMethod;
  /** 분류별 조정률. 0.1이면 10% 가산, -0.05면 5% 감액. 없으면 0 */
  adjust?: Partial<Record<QuoteClass, number>>;
  /** 담당자 할인 한도 (0~1). 넘으면 내부 확인 필요로 표시 */
  discountLimit: number;
  rounding: Rounding;
  /** VAT율. 표기용 */
  vatRate?: number;
};

/** 견적 행 입력 */
export type QuoteLineInput = {
  study: StandardStudy;
  /** 의뢰자가 GLP로 원하는지 */
  wantGlp: boolean;
  /** 단가표 기준 변경·추가. qty가 음수면 줄이기 (예: 시험군 1개 삭제) */
  changes?: { key: string; qty: number }[];
  /** 행 할인율 (0~1) */
  discount?: number;
  /** 담당자가 금액을 손으로 정했을 때. 계산 결과 대신 쓰고 표시를 남긴다 */
  manualAmount?: number | null;
  manualReason?: string;
};

export type CalcStep = { label: string; delta: number; after: number };

export type LineResult = {
  studyId: string;
  name: string;
  quoteClass: QuoteClass;
  glp: boolean;
  amount: number;
  steps: CalcStep[];
  /** 담당자가 확인해야 할 점 (예: 할인 한도 초과, 단가표에 없는 항목) */
  checks: string[];
  manual: boolean;
};

export type QuoteResult = { lines: LineResult[]; subtotal: number; total: number; vat: number; steps: CalcStep[]; checks: string[] };

const won = (n: number) => Math.round(n);

export function applyRounding(n: number, r: Rounding): number {
  const unit = r.unit > 0 ? r.unit : 1;
  const f = r.mode === "floor" ? Math.floor : r.mode === "ceil" ? Math.ceil : Math.round;
  return f(n / unit) * unit;
}

/** 견적 행 하나를 계산한다. 단계 순서는 고정. */
export function calcLine(input: QuoteLineInput, table: PriceTableRow[], rule: PricingRule): LineResult {
  const { study } = input;
  const steps: CalcStep[] = [];
  const checks: string[] = [];
  let v = 0;
  const push = (label: string, next: number) => {
    next = won(next);
    steps.push({ label, delta: next - v, after: next });
    v = next;
  };

  const toNonGlp = !input.wantGlp && study.glp;
  if (input.wantGlp && !study.glp) checks.push("이 표준 시험은 비GLP로 등록돼 있어 GLP 요청과 맞지 않습니다");

  // 1. 표준 가격 (별도 가격 방식의 비GLP는 여기서 비GLP 표준 가격으로 시작)
  const separate = toNonGlp && rule.nonGlp.kind === "separate";
  if (separate && study.nonGlpPrice == null) checks.push("비GLP 표준 가격이 등록되지 않아 GLP 가격으로 계산했습니다");
  const useSeparate = separate && study.nonGlpPrice != null;
  push(useSeparate ? "비GLP 표준 가격" : "표준 가격", useSeparate ? (study.nonGlpPrice as number) : study.basePrice);

  // 2. 설계 변경·추가 항목 (단가표)
  const byKey = new Map(table.map((r) => [r.key, r]));
  for (const c of input.changes ?? []) {
    if (!c.qty) continue;
    const row = byKey.get(c.key);
    if (!row) {
      checks.push(`단가표에 없는 항목: ${c.key}`);
      continue;
    }
    push(`${row.label} ${c.qty > 0 ? "+" : ""}${c.qty}${row.unit}`, v + row.amount * c.qty);
  }

  // 3. 비GLP 전환
  if (toNonGlp && !useSeparate) {
    const m = rule.nonGlp;
    if (m.kind === "rate") {
      push(`비GLP 전환 (${pct(m.rate)} 차감)`, v * (1 - clamp01(m.rate)));
    } else if (m.kind === "items") {
      const parts = (study.components ?? []).filter((p) => m.deductKeys.includes(p.key));
      if (!parts.length) checks.push("비GLP 차감 항목이 표준 가격 구성에 없어 차감하지 않았습니다");
      else push(`비GLP 전환 (${parts.map((p) => p.label).join("·")} 차감)`, v - parts.reduce((s, p) => s + p.amount, 0));
    }
  }

  // 4. 조정률
  const adj = rule.adjust?.[study.quoteClass] ?? 0;
  if (adj) push(`조정률 ${adj > 0 ? "+" : ""}${pct(adj)}`, v * (1 + adj));

  // 5. 할인
  const d = input.discount ?? 0;
  if (d) {
    if (d > rule.discountLimit) checks.push(`할인 ${pct(d)}가 한도 ${pct(rule.discountLimit)}를 넘습니다. 내부 확인이 필요합니다`);
    push(`할인 ${pct(d)}`, v * (1 - clamp01(d)));
  }

  // 6. 절사 (행 단위일 때)
  if (rule.rounding.at === "line") {
    const r = applyRounding(v, rule.rounding);
    if (r !== v) push(`절사 (${unitLabel(rule.rounding.unit)} 단위)`, r);
  }

  if (v < 0) {
    checks.push("계산 결과가 0원보다 작아 0원으로 맞췄습니다");
    push("0원 보정", 0);
  }

  // 수동 조정은 계산 결과를 대신하되 계산 내역은 그대로 둔다
  let manual = false;
  if (input.manualAmount != null) {
    manual = true;
    if (!input.manualReason?.trim()) checks.push("수동 조정 사유를 적어 주세요");
    push("수동 조정", input.manualAmount);
  }

  return { studyId: study.id, name: study.name, quoteClass: study.quoteClass, glp: input.wantGlp && study.glp, amount: v, steps, checks, manual };
}

/** 견적서 전체. 합계 절사는 rounding.at === "total"일 때만 한 번 한다. */
export function calcQuote(inputs: QuoteLineInput[], table: PriceTableRow[], rule: PricingRule): QuoteResult {
  const lines = inputs.map((i) => calcLine(i, table, rule));
  const subtotal = lines.reduce((s, l) => s + l.amount, 0);
  const steps: CalcStep[] = [{ label: "행 합계", delta: subtotal, after: subtotal }];
  let total = subtotal;
  if (rule.rounding.at === "total") {
    const r = applyRounding(total, rule.rounding);
    if (r !== total) steps.push({ label: `절사 (${unitLabel(rule.rounding.unit)} 단위)`, delta: r - total, after: r });
    total = r;
  }
  const vat = won(total * (rule.vatRate ?? 0.1));
  return { lines, subtotal, total, vat, steps, checks: lines.flatMap((l) => l.checks.map((c) => `${l.name}: ${c}`)) };
}

function clamp01(n: number): number {
  return Math.min(1, Math.max(0, n));
}
function pct(n: number): string {
  return `${Math.round(Math.abs(n) * 1000) / 10}%`;
}
function unitLabel(unit: number): string {
  if (unit >= 1e8 && unit % 1e8 === 0) return `${unit / 1e8}억 원`;
  if (unit >= 1e4 && unit % 1e4 === 0) return `${unit / 1e4}만 원`;
  return `${unit}원`;
}
