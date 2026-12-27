/**
 * CRO 회신 화면 타입.
 * 데이터는 rfq_invites / cro_quotes 에서 읽는다 (lib/quote-load.ts).
 */
import type { QuoteLineDef } from "./quote-items";
import { kindOfCategory, type Kind } from "./study-kinds";

export type RfqView = {
  /**
   * false: 참여 전 요약 (0023). 설계 규칙표 "참여 전에 보이는 것"만 채운다: 분야, 시험 항목(종·기간·GLP), 제출처, 요청 성격,
   * 의뢰자 기관 유형, 희망 착수, 회신 기한, 참여 결정 기한, 기밀 등급·CDA 필요 여부, 첨부 개수, 자리, 이용 조건 판.
   * 시험물질명(substance)·의뢰자 설명(situation·ask·common)·첨부 목록(files)은 비어 있다. true: 참여 뒤 요청서 전체
   */
  full: boolean;
  no: string;
  /** 참여 전 요약에서는 빈 문자열 */
  substance: string;
  /** 요청 시험 분야 (대분류) */
  categories: string[];
  client: string;
  /** CDA 요청의 첨부·상세가 체결 확인 전이라 비공개 */
  masked: boolean;
  /** 회사명·연락처 비공개 (선정 전). 모든 요청에 적용 */
  identityMasked: boolean;
  ddayLabel: string;
  urgent: boolean;
  confid: string;
  overview: [string, string][];
  rows: QuoteLineDef[];
  common: [string, string][];
  /** 분야별 상세 조건: 의뢰자가 요청서에 적은 칸 전부 (lib/quote-items.ts detailRowsOf). 참여 전 요약에서는 비어 있다 */
  details: { category: string; rows: [string, string][] }[];
  /** 의뢰자가 제안 받기에서 답한 상황 */
  situation: string[];
  /** 기관마다 달라 회신에서 설명을 요청하는 항목 */
  ask: string[];
  attachments: string;
  replyBy: string;
  authorities: string[];
  /** 첨부 파일 (CDA 마스킹이 아닐 때만 채움) */
  files: { id: string; name: string; size: number }[];
  /** 요청서에 번역 보고서가 있는지 (번역 주수 칸을 보일지). 참여 전 요약에서는 false */
  translation?: boolean;
};

export type ReplyItem = {
  seq: number;
  avail: "" | "가능" | "조건부 가능" | "불가";
  amount: string;
  weeks: string;
  reason?: string;
  /** 설계 요약 (카탈로그에서 채우거나 CRO가 수정) */
  design?: Record<string, unknown>;
  /** 초안 출처 */
  source?: "catalog" | "learned" | "manual";
  /** 요청 조건이 표준 설계와 달라 확인이 필요한 칸 */
  checks?: string[];
  unit?: "total" | "per_sample";
  unitPrice?: string;
  sampleCount?: string;
  /** 0029 일정: 이 시험 전에 끝나야 하는 단계의 행 번호 (101 이상은 일정 단계) */
  afterSeqs?: number[];
  /** 0029 일정: 시험 기간(보고서 초안까지) 뒤 최종보고서까지 주수 */
  reportWeeks?: string;
  /** 0029 일정: 최종보고서 뒤 번역 보고서까지 주수 (요청서에 번역이 있을 때) */
  translationWeeks?: string;
};

/** 견적 항목은 아니지만 일정에 넣는 단계 (분석법 검증, 조제물 예비시험 등). seq 는 101부터 */
export type ScheduleStep = { seq: number; name: string; weeks: string; after: number[] };
export const STEP_SEQ_BASE = 101;
export const MAX_STEPS = 12;

/** 회신 공통 조건 (§5) — 항목 3칸 외에 CRO가 채우는 것 */
export type ReplyCommon = {
  validUntil: string;   // 견적 유효기간 (YYYY-MM-DD)
  startDate: string;    // 전체 착수 가능일
  payTerms: string;     // 결제 조건 "30 · 40 · 30"
  substanceQty: string; // 시험물질 필요량
  reportLang: string;   // 보고서 언어
  includes: string[];   // 기본 포함 항목
};

/**
 * 기관이 회신에서 고르는 기본 포함 항목, 갈래별. 비교표가 같은 목록으로 포함·미포함을 견준다.
 * 독성 목록 하나만 쓰던 때는 임상병리 분석 요청에 "임상병리 미포함", 효력 요청에 "TK 분석 미포함"이 나왔다 (2026-12-27)
 */
export const INCL_BY_KIND: Record<Kind, string[]> = {
  tox: ["임상병리", "조직병리(검경 포함)", "TK 분석", "조제물분석", "통계분석", "QA 점검", "영문 보고서", "시험물질 보관"],
  pd: ["양성 대조군", "예비시험", "임상병리", "조직병리(검경 포함)", "조제물분석", "통계분석", "영문 보고서", "시험물질 보관"],
  pk: ["분석법 개발", "분석법 검증", "조제물분석", "PK 파라미터 산출", "QA 점검", "영문 보고서", "검체 보관"],
  other: ["시료 전처리", "QC 시료 분석", "원자료 제공", "통계분석", "QA 점검", "영문 보고서", "시료 보관"],
};
/** 저장할 때 받는 값: 모든 갈래의 항목 */
export const INCL_KEYS = [...new Set(Object.values(INCL_BY_KIND).flat())];
/** 요청의 분야(대분류)에 해당하는 갈래들의 포함 항목. 분야를 모르면 독성 목록 */
export function inclKeysFor(categories: string[]): string[] {
  const kinds = [...new Set(categories.map(kindOfCategory))];
  return kinds.length ? [...new Set(kinds.flatMap((k) => INCL_BY_KIND[k]))] : INCL_BY_KIND.tox;
}
export const REPORT_LANGS = ["국문", "영문", "국문 + 영문 번역", "일문"];

export const EMPTY_COMMON: ReplyCommon = { validUntil: "", startDate: "", payTerms: "", substanceQty: "", reportLang: "", includes: [] };

export type ReplyDraft = { items: ReplyItem[]; note: string; pdfName: string; status: "draft" | "submitted"; common: ReplyCommon; /** 저장된 회신이 없어 카탈로그로 만든 초안 */ prefilled?: boolean; /** 0029 일정 단계 */ steps?: ScheduleStep[] };
