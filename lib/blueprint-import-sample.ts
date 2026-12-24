/**
 * 과거 견적서에서 뽑은 규칙 초안의 예시 (견적 설계도 3단계, 검토 화면과 테스트용).
 * 가상의 기관 하나가 보낸 가상의 견적서 5건에서 찾았다고 가정한 값이다. 실제 어느 기관이나 의뢰자의 자료도 아니며, 금액은 꾸며 낸 값이다.
 * 실제 초안은 다음 단계에서 에이전트가 올린 파일을 읽고 만든다.
 */
import type { BpRule } from "./blueprint";
import type { QuoteRecord, RecTest } from "./quote-records";

export const SAMPLE_FILES = [
  "견적서_가상의뢰사A_반복투여13주.xlsx",
  "견적서_가상의뢰사B_반복투여4주_비글.xlsx",
  "견적서_가상의뢰사C_유전독성3종.pdf",
  "견적서_가상의뢰사D_반복투여26주.xlsx",
  "견적서_가상의뢰사E_반복투여4주.pdf",
];
const [A, B, C, D, E] = SAMPLE_FILES;

export const SAMPLE_DRAFTS: BpRule[] = [
  {
    id: "draft-recovery", sort: 101, mode: "suggest", status: "draft", origin: "ai",
    when: { category: "일반독성", match: "반복투여", minWeeks: 13 },
    do: [{ type: "recovery", groups: "ctrl_high", perSex: 5 }],
    evidence: { seen: 2, total: 2, files: [A, D] },
  },
  {
    id: "draft-formulation", sort: 102, mode: "suggest", status: "draft", origin: "ai",
    when: { category: "일반독성", match: "반복투여" },
    do: [{ type: "line", label: "조제물 분석", amount: 3_000_000 }],
    evidence: { seen: 4, total: 4, files: [A, B, D, E] },
  },
  {
    id: "draft-beagle", sort: 103, mode: "suggest", status: "draft", origin: "ai",
    when: { category: "일반독성", match: "반복투여", species: ["비글"] },
    do: [{ type: "eval", name: "심전도" }],
    evidence: { seen: 1, total: 1, files: [B] },
  },
  {
    id: "draft-tk", sort: 104, mode: "suggest", status: "draft", origin: "ai",
    when: { category: "일반독성", match: "반복투여", minWeeks: 4 },
    do: [{ type: "eval", name: "TK 병행" }],
    evidence: { seen: 3, total: 4, files: [A, D, E] },
  },
  {
    id: "draft-genotox", sort: 105, mode: "suggest", status: "draft", origin: "ai",
    when: { items: ["유전독성::복귀돌연변이(Ames, TG 471)"], together: ["유전독성::염색체이상 in vitro(TG 473)", "유전독성::소핵 in vivo(마우스)"] },
    do: [{ type: "line", label: "유전독성 3종 묶음 할인", amount: -1_500_000 }],
    evidence: { seen: 1, total: 1, files: [C] },
  },
];

// ───────────── 견적 이력 예시 (견적 설계도 4단계) ─────────────
// 가상의 기관이 올렸다고 가정한 가상의 과거 견적서 8건을 견적 기록으로 정리한 값. 금액은 꾸며 낸 값이다.
// 검토 화면에서 "초안 만들기"를 누르면 이 기록을 다시 세어(lib/quote-records mine) 초안을 낸다.

const K = {
  r4: "일반독성::반복투여 4주(랫드)",
  r13: "일반독성::반복투여 13주(랫드)",
  r26: "일반독성::반복투여 26주(랫드)",
  single: "일반독성::단회투여(랫드)",
  ames: "유전독성::복귀돌연변이(Ames, TG 471)",
  ca: "유전독성::염색체이상 in vitro(TG 473)",
  mn: "유전독성::소핵 in vivo(마우스)",
};
const rt = (itemKey: string, weeks: number | null, more: Partial<RecTest> = {}): RecTest => {
  const [category, item] = itemKey.split("::");
  return { itemKey, category, item, weeks, species: itemKey.includes("마우스") ? "마우스" : "랫드", route: "경구", glp: "GLP", evals: [], extras: [], recovery: null, ...more };
};
const tk = { name: "TK 병행" };
const form = (amount: number) => ({ label: "조제물 분석", amount });
const rec5 = { groups: "ctrl_high" as const, perSex: 5 };
const bundle = { label: "유전독성 3종 묶음 할인", amount: -1_500_000 };

export const SAMPLE_RECORD_FILES = [
  "견적서_가상의뢰사A_반복투여4주.xlsx",
  "견적서_가상의뢰사B_반복투여13주.xlsx",
  "견적서_가상의뢰사C_반복투여4주.pdf",
  "견적서_가상의뢰사D_반복투여26주.xlsx",
  "견적서_가상의뢰사E_단회투여.pdf",
  "견적서_가상의뢰사F_유전독성3종.pdf",
  "견적서_가상의뢰사G_유전독성2종.xlsx",
  "견적서_가상의뢰사H_유전독성과반복투여.xlsx",
];
const F = SAMPLE_RECORD_FILES;

export const SAMPLE_RECORDS: QuoteRecord[] = [
  { source: "upload", label: F[0], quotedOn: "2026-03-10", tests: [rt(K.r4, 4, { evals: [tk], extras: [form(3_000_000)] }), rt(K.single, null)] },
  { source: "upload", label: F[1], quotedOn: "2026-05-02", tests: [rt(K.r4, 4, { evals: [tk], extras: [form(3_200_000)] }), rt(K.r13, 13, { evals: [tk], extras: [form(3_200_000)], recovery: rec5 })] },
  { source: "upload", label: F[2], quotedOn: "2026-06-21", tests: [rt(K.r4, 4, { evals: [tk], extras: [form(3_000_000)] })] },
  { source: "upload", label: F[3], quotedOn: "2026-08-14", tests: [rt(K.r26, 26, { evals: [tk], extras: [form(3_500_000)], recovery: rec5 })] },
  { source: "upload", label: F[4], quotedOn: "2026-09-03", tests: [rt(K.single, null)] },
  { source: "upload", label: F[5], quotedOn: "2025-11-27", tests: [rt(K.ames, null, { extras: [bundle] }), rt(K.ca, null), rt(K.mn, null)] },
  { source: "upload", label: F[6], quotedOn: "2026-02-05", tests: [rt(K.ames, null), rt(K.ca, null)] },
  { source: "upload", label: F[7], quotedOn: "2026-10-30", tests: [rt(K.ames, null, { extras: [bundle] }), rt(K.ca, null), rt(K.mn, null), rt(K.r13, 13, { evals: [tk], extras: [form(3_300_000)], recovery: rec5 })] },
];

/** 검토 화면 견적 이력: 예시 기록에 id 를 붙인 것 */
export const SAMPLE_HISTORY: QuoteRecord[] = SAMPLE_RECORDS.map((r, i) => ({ ...r, id: `sample-rec-${i + 1}` }));

/**
 * 검토 화면: 단추에서 보낸 것으로 꾸민 견적서 4건 (5번 "안 쓰는 규칙" 보기용).
 * 반복투여 13주에 TK 는 넣었지만 회복군은 모두 뺐다. 그래서 예시 규칙 "13주 이상이면 회복군 기본"이 끌지 묻는 규칙이 된다
 */
export const SAMPLE_SENT: QuoteRecord[] = [
  { id: "sample-sent-1", source: "danchu", label: "DQ-2026-0141", quotedOn: "2026-11-05", tests: [rt(K.r13, 13, { evals: [tk], extras: [form(3_300_000)] })] },
  { id: "sample-sent-2", source: "danchu", label: "DQ-2026-0147", quotedOn: "2026-11-19", tests: [rt(K.r13, 13, { evals: [tk], extras: [form(3_300_000)] })] },
  { id: "sample-sent-3", source: "danchu", label: "DQ-2026-0152", quotedOn: "2026-12-01", tests: [rt(K.r26, 26, { evals: [tk], extras: [form(3_500_000)] })] },
  { id: "sample-sent-4", source: "danchu", label: "DQ-2026-0158", quotedOn: "2026-12-08", tests: [rt(K.r13, 13, { evals: [tk], extras: [form(3_300_000)] })] },
];

/**
 * 검토 화면: 1년이 넘은 예시 견적 1건 (6번 "비슷한 지난 견적" 칸에 "1년 전" 표시 보기용).
 * 미리보기 견적서의 13주 시험과 동물·경로까지 같아서 가장 비슷한 견적으로 맨 위에 온다
 */
export const SAMPLE_OLD: QuoteRecord[] = [
  { id: "sample-old-1", source: "upload", label: "견적서_가상의뢰사I_반복투여13주_비글.xlsx", quotedOn: "2025-09-18", tests: [{ ...rt(K.r13, 13, { evals: [tk], extras: [form(2_900_000)], recovery: rec5 }), species: "비글", route: "정맥(IV)" }] },
];
