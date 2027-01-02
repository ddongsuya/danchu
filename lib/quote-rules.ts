/**
 * 견적서 계산 규칙 (0055, 2026-12-11 사용자 결정). 기관마다 다르게 정한다.
 *
 * 순서는 고정이다 (2026-12-10 결정):
 *   표준가 → 설계 변경·추가 항목 → 비GLP 전환 → 조정률 → 할인 → 절사 → 부가세
 *
 * - 비GLP 전환: 표준이 GLP인 시험을 견적서에서 Non-GLP로 바꾸면 기관이 고른 한 방식으로 뺀다.
 *   rate  정률 차감 (소계 × n%)
 *   items 항목 차감 (QA 점검·GLP 자료 보관처럼 기관이 적은 금액을 뺀다)
 *   price 별도 가격 (시험 목록의 비GLP 표준가. 기준가를 그 비율만큼 낮춘다)
 *   의뢰자 견적서에 "비GLP 전환" 줄로 보인다.
 * - 조정률: 갈래별 가감 %. 기관 내부 값이라 의뢰자에게는 줄로 보이지 않고 기준가에 녹는다.
 *   효력은 단가표 관리비·이익 %가 같은 일을 해서 걸지 않는다.
 * - 할인 한도: 견적서 합계 대비 %. 넘어도 막지 않고, 편집 화면이 경고하고 사유를 받는다.
 * - 절사: 단위(1만·10만·100만 원)와 방식(버림·반올림), 시험마다(기본) 또는 합계(공급가액)에서.
 *   합계에서 절사하면 할인처럼 시험 금액 합과 공급가액이 달라져, 회신 비교표 옆에 기관 견적서를 보이지 않는다 (docMatchesQuote).
 *
 * 견적서는 만들 때의 규칙을 사본(DocData.rules)으로 담는다. 기관이 규칙을 바꿔도 이미 만든 견적서 금액은 그대로다.
 * 규칙이 비어 있으면(EMPTY_RULES) 금액은 규칙이 생기기 전과 똑같다.
 *
 * 이 파일은 DB·화면을 모른다.
 */

export type NonGlpMethod = "none" | "rate" | "items" | "price";
export type RoundUnit = 0 | 10_000 | 100_000 | 1_000_000;
export type RoundMode = "floor" | "round";
export type RoundAt = "test" | "total";
export type RuleKind = "tox" | "pk" | "other";

export type NonGlpItem = { id: string; label: string; amount: number };

export type QuoteRules = {
  nonGlp: { method: NonGlpMethod; pct: number; items: NonGlpItem[] };
  /** 갈래별 조정률 % (-50 ~ 100). 효력은 없다 */
  adjust: Record<RuleKind, number>;
  /** 할인 한도 % (1 ~ 100). null 이면 한도 없음 */
  discountLimit: number | null;
  round: { unit: RoundUnit; mode: RoundMode; at: RoundAt };
};

export const EMPTY_RULES: QuoteRules = {
  nonGlp: { method: "none", pct: 0, items: [] },
  adjust: { tox: 0, pk: 0, other: 0 },
  discountLimit: null,
  round: { unit: 0, mode: "floor", at: "test" },
};

export const NON_GLP_METHODS: { key: NonGlpMethod; name: string; help: string }[] = [
  { key: "none", name: "따로 계산하지 않음", help: "Non-GLP로 바꿔도 금액은 그대로예요." },
  { key: "rate", name: "정률 차감", help: "설계를 반영한 금액에서 정한 %를 빼요." },
  { key: "items", name: "항목 차감", help: "QA 점검처럼 GLP에만 드는 항목 금액을 빼요." },
  { key: "price", name: "별도 가격", help: "시험 목록에 적은 비GLP 표준가를 써요." },
];
export const ROUND_UNITS: { key: RoundUnit; name: string }[] = [
  { key: 0, name: "안 함" },
  { key: 10_000, name: "1만 원" },
  { key: 100_000, name: "10만 원" },
  { key: 1_000_000, name: "100만 원" },
];
export const RULE_KIND_NAME: Record<RuleKind, string> = { tox: "독성시험", pk: "약동학시험", other: "개별 분석" };

const MAX_WON = 100_000_000_000;
const ROUND_UNIT_KEYS: RoundUnit[] = [0, 10_000, 100_000, 1_000_000];

function clampInt(v: unknown, min: number, max: number, dflt: number): number {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : dflt;
}

/** 저장 전·읽은 뒤 정리. 모르는 값은 기본값(규칙 없음)으로 */
export function cleanRules(raw: unknown): QuoteRules {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const ng = (o.nonGlp && typeof o.nonGlp === "object" ? o.nonGlp : {}) as Record<string, unknown>;
  const method = NON_GLP_METHODS.some((m) => m.key === ng.method) ? (ng.method as NonGlpMethod) : "none";
  const items: NonGlpItem[] = (Array.isArray(ng.items) ? ng.items : [])
    .filter((x) => x && typeof x === "object")
    .slice(0, 10)
    .map((x, i) => {
      const v = x as Record<string, unknown>;
      return {
        id: typeof v.id === "string" && v.id ? v.id.slice(0, 40) : `n${i + 1}`,
        label: typeof v.label === "string" ? v.label.trim().slice(0, 60) : "",
        amount: clampInt(v.amount, 0, MAX_WON, 0),
      };
    })
    .filter((x) => x.label || x.amount);
  const adj = (o.adjust && typeof o.adjust === "object" ? o.adjust : {}) as Record<string, unknown>;
  const r = (o.round && typeof o.round === "object" ? o.round : {}) as Record<string, unknown>;
  const unit = ROUND_UNIT_KEYS.includes(Number(r.unit) as RoundUnit) ? (Number(r.unit) as RoundUnit) : 0;
  const lim = o.discountLimit == null || o.discountLimit === "" ? 0 : Number(o.discountLimit);
  const limit = Number.isFinite(lim) && lim >= 1 ? clampInt(lim, 1, 100, 0) : null;
  return {
    nonGlp: { method, pct: clampInt(ng.pct, 0, 90, 0), items },
    adjust: { tox: clampInt(adj.tox, -50, 100, 0), pk: clampInt(adj.pk, -50, 100, 0), other: clampInt(adj.other, -50, 100, 0) },
    discountLimit: limit,
    round: { unit, mode: r.mode === "round" ? "round" : "floor", at: r.at === "total" ? "total" : "test" },
  };
}

export const isEmptyRules = (r: QuoteRules | null | undefined): boolean => {
  if (!r) return true;
  return r.nonGlp.method === "none" && !r.adjust.tox && !r.adjust.pk && !r.adjust.other && r.discountLimit == null && !r.round.unit;
};

/** 절사. 단위가 0이면 그대로 */
export function roundWon(v: number, unit: RoundUnit, mode: RoundMode): number {
  if (!unit) return v;
  const q = mode === "round" ? Math.round(v / unit) : Math.floor(v / unit);
  return q * unit;
}

const won = (v: number) => v.toLocaleString("ko-KR");

/** 비GLP 전환으로 뺄 금액과 계산식. 뺄 것이 없으면 null */
export function nonGlpDeduction(
  rules: QuoteRules,
  p: { subtotal: number; base: number; stdPrice: number | null; nonGlpPrice: number | null | undefined },
): { amount: number; label: string; formula: string } | null {
  const { method, pct, items } = rules.nonGlp;
  if (p.subtotal <= 0) return null;
  if (method === "rate") {
    if (!pct) return null;
    const amount = Math.min(p.subtotal, Math.round((p.subtotal * pct) / 100));
    return amount ? { amount, label: `비GLP 전환 · ${pct}% 차감`, formula: `${won(p.subtotal)} × ${pct}%` } : null;
  }
  if (method === "items") {
    const list = items.filter((x) => x.amount > 0);
    const sum = list.reduce((a, x) => a + x.amount, 0);
    if (!sum) return null;
    const amount = Math.min(p.subtotal, sum);
    const names = list.map((x) => x.label || "항목").join(", ");
    return { amount, label: `비GLP 전환 · ${names} 제외`, formula: list.map((x) => won(x.amount)).join(" + ") };
  }
  if (method === "price") {
    const std = p.stdPrice, ng = p.nonGlpPrice;
    if (!std || ng == null || ng >= std || p.base <= 0) return null;
    // 지금 조건의 기준가를 대표 조건 표준가 대비 비GLP 표준가 비율로 낮춘다 (대표 조건이면 그대로 차액)
    const amount = Math.min(p.subtotal, p.base === std ? std - ng : Math.round((p.base * (std - ng)) / std));
    return amount ? { amount, label: "비GLP 전환 · 비GLP 표준가", formula: `표준가 ${won(std)} → 비GLP ${won(ng)}` } : null;
  }
  return null;
}

/** 조정률 금액 (효력은 0) */
export function adjustAmount(rules: QuoteRules, kind: "tox" | "pd" | "pk" | "other", amount: number): { pct: number; amount: number } {
  const pct = kind === "pd" ? 0 : rules.adjust[kind] ?? 0;
  return { pct, amount: pct ? Math.round((amount * pct) / 100) : 0 };
}

/** 할인이 한도를 넘었나 (한도 없음 → false) */
export function overDiscountLimit(rules: QuoteRules | null | undefined, sum: number, discount: number): boolean {
  if (!rules?.discountLimit || discount <= 0 || sum <= 0) return false;
  return discount > Math.floor((sum * rules.discountLimit) / 100);
}

/** 설정 화면 예시: 표준가 23,456,000원인 독성시험 하나를 Non-GLP 로 바꾸고 할인 없이 */
export const RULE_EXAMPLE = { std: 23_456_000, nonGlp: 19_000_000 } as const;

export type RuleStep = { label: string; amount: number; note?: string };

export function ruleExample(r: QuoteRules): { steps: RuleStep[]; supply: number } {
  const { std, nonGlp } = RULE_EXAMPLE;
  const steps: RuleStep[] = [{ label: "표준가 (GLP)", amount: std }];
  let sub: number = std;
  const d = nonGlpDeduction(r, { subtotal: sub, base: sub, stdPrice: std, nonGlpPrice: nonGlp });
  if (d) { steps.push({ label: "비GLP 전환", amount: -d.amount, note: d.formula }); sub -= d.amount; }
  const a = adjustAmount(r, "tox", sub);
  if (a.amount) { steps.push({ label: `조정률 ${a.pct > 0 ? "+" : ""}${a.pct}%`, amount: a.amount, note: "의뢰자 견적서에는 줄 없이 금액에 포함" }); sub += a.amount; }
  if (r.round.unit) {
    const rd = roundWon(sub, r.round.unit, r.round.mode);
    if (rd !== sub) { steps.push({ label: "단수 정리", amount: rd - sub }); sub = rd; }
  }
  return { steps, supply: sub };
}
