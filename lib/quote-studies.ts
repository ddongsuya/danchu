/**
 * 견적서 툴 표준 시험 (명세서 v0.2 §4-1).
 *
 * 표준 시험은 역량 카탈로그(cro_catalog)의 한 조합에 견적용 칸을 더한 것이다:
 * 분류, 표준 가격과 그 가격이 GLP 기준인지, 비GLP 표준 가격, 가격 구성, 기본 평가항목 세트, 세부 설명 문구.
 * 이 파일은 화면·API 가 같이 쓰는 순수 함수만 둔다 (입력 정리, 확인 표시, 계산 엔진용 변환).
 * 금액과 평가항목은 기관이 정한다. 아래 평가항목 목록은 처음 채울 때 쓰는 설계 예이며 기관이 켜고 끄고 더한다.
 */
import { quoteClassOf, QUOTE_CLASS_LABEL, type PriceComponent, type QuoteClass, type StandardStudy } from "./quote-calc";

export type Endpoint = { key: string; label: string; on: boolean };

/** 화면이 다루는 표준 시험 한 건 */
export type StudyQuote = {
  id: string;
  item_key: string;
  category: string;
  item: string;
  /** 조합 이름 (동물종 · 경로 · 시험법) */
  variant: string;
  /** 설계 한 줄 요약 */
  design: string;
  weeks: number | null;
  available: boolean;
  /** 기관이 직접 고른 분류. null 이면 대분류로 정한다 */
  quote_class: QuoteClass | null;
  std_price: number | null;
  std_price_glp: boolean;
  nonglp_price: number | null;
  price_parts: PriceComponent[];
  endpoints: Endpoint[];
  detail: string | null;
};

/** 저장할 수 있는 칸 */
export type StudyPatch = Pick<StudyQuote, "quote_class" | "std_price" | "std_price_glp" | "nonglp_price" | "price_parts" | "endpoints" | "detail">;

export const QUOTE_CLASSES: QuoteClass[] = ["tox", "pk", "pd", "other"];
export { QUOTE_CLASS_LABEL };

/** 분류별 평가항목 설계 예 (명세서 §4-1). 처음 채울 때만 쓴다 */
export const ENDPOINT_EXAMPLES: Record<QuoteClass, string[]> = {
  tox: ["일반증상", "체중", "사료섭취량", "안과검사", "요검사", "혈액학", "혈액생화학", "부검", "장기무게", "조직병리"],
  pk: ["혈중농도 분석", "약동학 파라미터 산출", "분석법 검증"],
  pd: ["모델 유도 확인", "행동평가", "혈액 지표", "영상", "조직병리"],
  other: ["분석 항목"],
};

/** 가격 구성 설계 예 (명세서 §4-1 [가정]). 효력은 기존 비용 구분 5개와 같은 이름을 쓴다 */
export const PART_EXAMPLES: Record<QuoteClass, { key: string; label: string }[]> = {
  tox: [
    { key: "animal", label: "동물비" },
    { key: "dosing", label: "투여·관찰" },
    { key: "analysis", label: "임상병리 분석" },
    { key: "path", label: "병리" },
    { key: "report", label: "보고서" },
    { key: "qa", label: "QA 점검" },
    { key: "archive", label: "GLP 자료보관" },
  ],
  pk: [
    { key: "method", label: "분석법 개발·검증" },
    { key: "samples", label: "검체 분석" },
    { key: "report", label: "보고서" },
  ],
  pd: [
    { key: "cost_animal", label: "동물·모델 유도" },
    { key: "cost_dosing", label: "투여·관찰" },
    { key: "cost_eval", label: "평가·분석" },
    { key: "cost_path", label: "병리" },
    { key: "cost_report", label: "보고서·통계" },
  ],
  other: [
    { key: "analysis", label: "분석" },
    { key: "report", label: "보고서" },
  ],
};

export function classOf(s: Pick<StudyQuote, "quote_class" | "category">): QuoteClass {
  return s.quote_class ?? quoteClassOf(s.category);
}

export function defaultEndpoints(c: QuoteClass): Endpoint[] {
  return ENDPOINT_EXAMPLES[c].map((label, i) => ({ key: `e${i + 1}`, label, on: true }));
}

export function partsTotal(parts: PriceComponent[]): number {
  return parts.reduce((s, p) => s + (Number.isFinite(p.amount) ? p.amount : 0), 0);
}

/** 화면에 띄울 확인 표시. 저장을 막지는 않는다 */
export function studyChecks(s: Pick<StudyQuote, "std_price" | "std_price_glp" | "nonglp_price" | "price_parts" | "endpoints">): string[] {
  const out: string[] = [];
  if (s.std_price == null) out.push("표준 가격이 비어 있습니다. 견적서에서 이 시험을 쓰려면 채워 주세요.");
  if (s.std_price != null && s.price_parts.length > 0) {
    const t = partsTotal(s.price_parts);
    if (t !== s.std_price) out.push(`가격 구성 합계(${t.toLocaleString("ko-KR")}원)가 표준 가격(${s.std_price.toLocaleString("ko-KR")}원)과 다릅니다.`);
  }
  if (s.std_price != null && s.nonglp_price != null && s.std_price_glp && s.nonglp_price > s.std_price) out.push("비GLP 가격이 GLP 표준 가격보다 높습니다.");
  if (!s.std_price_glp && s.nonglp_price != null) out.push("표준 가격이 비GLP 기준이면 비GLP 가격은 쓰지 않습니다.");
  return out;
}

/** 견적서에 쓸 준비가 됐는지 (표준 가격이 있으면 된다) */
export const studyReady = (s: Pick<StudyQuote, "std_price">) => s.std_price != null;

const MAX_PRICE = 1e13 - 1;
const price = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : typeof v === "string" && /^\d{1,13}$/.test(v.replace(/,/g, "")) ? Number(v.replace(/,/g, "")) : NaN;
  return Number.isFinite(n) && n >= 0 && n <= MAX_PRICE ? Math.round(n) : NaN;
};
const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const slug = (s: string, i: number) => s.replace(/[^\p{L}\p{N}_-]+/gu, "_").replace(/^_+|_+$/g, "").slice(0, 40) || `k${i + 1}`;

/** 입력 정리. 틀린 값은 errors 로 돌려주고 저장하지 않는다 */
export function cleanStudyPatch(raw: unknown): { patch: StudyPatch; errors: string[] } {
  const r = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const errors: string[] = [];
  const qc = r.quote_class;
  const quote_class = qc === null || qc === undefined || qc === "" ? null : QUOTE_CLASSES.includes(qc as QuoteClass) ? (qc as QuoteClass) : null;
  if (qc && !QUOTE_CLASSES.includes(qc as QuoteClass)) errors.push("분류가 올바르지 않습니다.");

  const std = price(r.std_price);
  if (Number.isNaN(std)) errors.push("표준 가격은 0 이상의 숫자로 적어 주세요.");
  const ng = price(r.nonglp_price);
  if (Number.isNaN(ng)) errors.push("비GLP 가격은 0 이상의 숫자로 적어 주세요.");

  const parts: PriceComponent[] = [];
  const seen = new Set<string>();
  if (Array.isArray(r.price_parts)) {
    (r.price_parts as unknown[]).slice(0, 20).forEach((p, i) => {
      const o = p && typeof p === "object" ? (p as Record<string, unknown>) : {};
      const label = text(o.label, 60);
      const amount = price(o.amount);
      if (!label && (amount == null || amount === 0)) return; // 빈 줄은 버린다
      if (!label) { errors.push(`가격 구성 ${i + 1}번째 줄의 이름을 적어 주세요.`); return; }
      if (amount == null || Number.isNaN(amount)) { errors.push(`가격 구성 "${label}"의 금액을 숫자로 적어 주세요.`); return; }
      let key = text(o.key, 40) || slug(label, i);
      while (seen.has(key)) key = `${key}_${i + 1}`;
      seen.add(key);
      parts.push({ key, label, amount });
    });
  }

  const endpoints: Endpoint[] = [];
  const eseen = new Set<string>();
  if (Array.isArray(r.endpoints)) {
    (r.endpoints as unknown[]).slice(0, 40).forEach((e, i) => {
      const o = e && typeof e === "object" ? (e as Record<string, unknown>) : {};
      const label = text(o.label, 60);
      if (!label) return;
      let key = text(o.key, 40) || slug(label, i);
      while (eseen.has(key)) key = `${key}_${i + 1}`;
      eseen.add(key);
      endpoints.push({ key, label, on: o.on !== false });
    });
  }

  return {
    patch: {
      quote_class,
      std_price: Number.isNaN(std) ? null : std,
      std_price_glp: r.std_price_glp !== false,
      nonglp_price: Number.isNaN(ng) ? null : ng,
      price_parts: parts,
      endpoints,
      detail: text(r.detail, 2000) || null,
    },
    errors,
  };
}

/** 계산 엔진(lib/quote-calc.ts)이 받는 모양으로. 표준 가격이 없으면 null */
export function toStandardStudy(s: StudyQuote): StandardStudy | null {
  if (s.std_price == null) return null;
  return {
    id: s.id,
    name: s.item,
    quoteClass: classOf(s),
    glp: s.std_price_glp,
    basePrice: s.std_price,
    nonGlpPrice: s.std_price_glp && s.nonglp_price != null ? s.nonglp_price : undefined,
    components: s.price_parts,
  };
}
