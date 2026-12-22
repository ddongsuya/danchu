/**
 * 견적서 테스트 모드의 고정 예시 데이터. 운영 DB를 읽지 않아 언제 열어도 같은 결과가 나온다.
 * 시험 이름과 표준가는 단추에 있는 기관 시험 목록(2026-12-15 읽기)을 바탕으로 반복투여와 회복시험을 나눴고, 고객과 이번 금액은 예시다.
 */
import type { LabRequest, OrgRules, StdTest } from "./engine";

const RAT = { species: "SD 랫드", route: "경구", glp: "GLP" as const };
const INVITRO = { species: null, route: null, glp: "GLP" as const, recoveryWeeks: null };

export const STD_LIST: StdTest[] = [
  { id: "single", name: "단회투여독성", category: "일반독성", aliases: ["단회투여독성시험", "단회"], cond: { ...RAT, recoveryWeeks: null }, price: 4_600_000 },
  { id: "drf2", name: "용량결정(DRF) 2주", category: "일반독성", aliases: ["DRF 2주", "용량설정시험 2주"], cond: { ...RAT, recoveryWeeks: null }, price: 18_000_000 },
  { id: "drf4", name: "용량결정(DRF) 4주", category: "일반독성", aliases: ["DRF 4주"], cond: { ...RAT, recoveryWeeks: null }, price: null, last: 27_000_000 },
  { id: "rep4", name: "반복투여 4주", category: "일반독성", aliases: ["4주 반복투여독성", "반복투여독성 4주"], cond: { ...RAT, recoveryWeeks: 2 }, price: 31_000_000 },
  { id: "rep4r2", name: "회복시험 2주", category: "일반독성", recoveryOf: "rep4", cond: { ...RAT, recoveryWeeks: 2 }, price: 4_000_000 },
  { id: "rep4r4", name: "회복시험 4주", category: "일반독성", recoveryOf: "rep4", cond: { ...RAT, recoveryWeeks: 4 }, price: null, last: 8_000_000 },
  { id: "rep13", name: "반복투여 13주", category: "일반독성", aliases: ["13주 반복투여독성", "반복투여독성 13주"], cond: { ...RAT, recoveryWeeks: 4 }, price: null, last: 89_000_000 },
  { id: "ames", name: "복귀돌연변이(Ames)", category: "유전독성", aliases: ["Ames", "복귀돌연변이시험"], cond: INVITRO, price: null, last: 6_500_000 },
  { id: "chrom", name: "염색체이상", category: "유전독성", aliases: ["염색체이상시험"], cond: INVITRO, price: null, last: 15_000_000 },
  { id: "micro", name: "소핵", category: "유전독성", aliases: ["소핵시험"], cond: { ...RAT, recoveryWeeks: null }, price: null, last: 18_000_000 },
  { id: "tk", name: "TK(독성동태)", category: "독성동태", aliases: ["TK", "독성동태"], cond: { ...RAT, recoveryWeeks: null }, price: null },
  { id: "validation", name: "분석법 검증(Full)", category: "독성동태", aliases: ["분석법 검증", "밸리데이션"], cond: INVITRO, price: null, last: 25_000_000 },
  { id: "formulation", name: "조제물분석 함량", category: "조제물분석", aliases: ["조제물분석", "함량"], cond: INVITRO, price: null, last: 8_000_000 },
  { id: "homog", name: "조제물분석 균질성", category: "조제물분석", cond: INVITRO, price: null, last: 8_000_000 },
  { id: "stab", name: "조제물분석 안정성", category: "조제물분석", cond: INVITRO, price: null, last: 8_000_000 },
  { id: "local", name: "국소내성", category: "국소독성", cond: { species: "NZW 토끼", route: "피부", glp: "GLP", recoveryWeeks: null }, price: null, last: 5_000_000 },
  { id: "llna", name: "LLNA", category: "피부감작성", aliases: ["국소림프절시험"], cond: { species: "CBA 마우스", route: "피부", glp: "GLP", recoveryWeeks: null }, price: null, last: 15_000_000 },
];

/** 지금 우리 기관 규칙: 비GLP는 표준가의 80%, 회복시험은 기간마다 따로 표준 */
export const RULES: OrgRules = { nonGlp: { kind: "rate", pct: 80 }, adjustPct: 0, roundUnit: 100_000, vat: { pct: 10, mode: "separate" }, discountLimitPct: 10 };
/** 조정 규칙을 아직 하나도 정하지 않은 기관 (C5) */
export const RULES_EMPTY: OrgRules = { ...RULES, nonGlp: null };
/** 회복시험 4주 표준가까지 있는 기관 (C6) */
export const STD_LIST_R4: StdTest[] = STD_LIST.map((s) => (s.id === "rep4r4" ? { ...s, price: 8_000_000 } : s));
/** 기관 조정률 3%, 절사 10만 원 (E2) */
export const RULES_ADJ: OrgRules = { ...RULES, adjustPct: 3 };

const FULL = (glp: "GLP" | "Non-GLP", rec: number | null = null) => ({ species: "SD 랫드", route: "경구", glp, recoveryWeeks: rec });
const EMPTY = { species: null, route: null, glp: null, recoveryWeeks: null };

export const REQ_GANA: LabRequest = {
  id: "gana", client: "가나바이오 (예시)", product: "GN-201", receivedOn: "2026-12-14",
  tests: [
    { name: "단회투여독성", cond: FULL("GLP") },
    { name: "DRF 2주", cond: FULL("Non-GLP") },
    { name: "4주 반복투여독성", cond: { species: "SD 랫드", route: "경구", glp: null, recoveryWeeks: 4 } },
    { name: "Ames", cond: { ...EMPTY, glp: "GLP" } },
    { name: "hERG", cond: { ...EMPTY, glp: "GLP" } },
  ],
  tk: true,
  formulation: true,
};

export const REQ_DAON: LabRequest = {
  id: "daon", client: "다온제약 (예시)", product: "DA-07", receivedOn: "2026-12-13",
  tests: [
    { name: "단회투여독성", cond: FULL("GLP") },
    { name: "DRF 2주", cond: FULL("Non-GLP") },
    { name: "반복투여 4주", cond: FULL("GLP", 2) },
  ],
};

export const REQ_MARU: LabRequest = {
  id: "maru", client: "마루바이오 (예시)", product: "MR-3", receivedOn: "2026-12-12",
  tests: [
    { name: "단회투여독성", cond: EMPTY },
    { name: "반복투여 4주", cond: EMPTY },
  ],
};

export const REQ_BARUN: LabRequest = {
  id: "barun", client: "바른제약 (예시)", product: "BR-12", receivedOn: "2026-12-11",
  tests: [
    { name: "반복투여 4주", cond: FULL("Non-GLP", 4) },
    { name: "단회투여독성", cond: FULL("GLP") },
  ],
};

export const REQ_SORA: LabRequest = {
  id: "sora", client: "소라헬스 (예시)", product: "SR-5", receivedOn: "2026-12-10",
  tests: [{ name: "반복투여 4주", cond: FULL("GLP", 0) }],
};

export const REQUESTS: LabRequest[] = [REQ_GANA, REQ_DAON, REQ_MARU, REQ_BARUN, REQ_SORA];

/** 우리 기관 표시 (견적서 머리) */
export const SUPPLIER = { name: "우리 기관 (예시)", person: "김 책임", email: "quote@example.invalid" };
/** 이 기관이 이번 달에 이미 쓴 견적번호 */
export const ISSUED = ["Q-2612-001", "Q-2612-002"];
export const TODAY = "2026-12-18";
