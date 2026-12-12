/**
 * 과거 견적서에서 뽑은 규칙 초안의 예시 (견적 설계도 3단계, 검토 화면과 테스트용).
 * 가상의 기관 하나가 보낸 가상의 견적서 5건에서 찾았다고 가정한 값이다. 실제 어느 기관이나 의뢰자의 자료도 아니며, 금액은 꾸며 낸 값이다.
 * 실제 초안은 다음 단계에서 에이전트가 올린 파일을 읽고 만든다.
 */
import type { BpRule } from "./blueprint";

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
