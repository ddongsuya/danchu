/**
 * 기관별 견적 설계도의 예시 규칙 6개 (2026-12-12 사용자 확인).
 * 가상의 기관 하나가 쓰는 방식을 보여 주는 예다. 실제 어느 기관의 자료도 아니며, 금액은 꾸며 낸 값이다.
 * 테스트와, 다음 단계의 규칙 관리 화면 "예시로 시작하기"에 쓴다.
 */
import type { BpRule } from "./blueprint";

const REPEAT_13 = "일반독성::반복투여 13주";
const DRF_4 = "일반독성::용량결정(DRF) 4주";
const AMES = "유전독성::복귀돌연변이(Ames, TG 471)";
const CA = "유전독성::염색체이상 in vitro(TG 473)";
const MN = "유전독성::소핵 in vivo(마우스)";

export const EXAMPLE_RULES: BpRule[] = [
  {
    id: "ex-tk", sort: 1, mode: "suggest", status: "on", origin: "manual",
    when: { category: "일반독성", match: "반복투여", minWeeks: 4 },
    do: [{ type: "eval", name: "TK 병행" }],
    note: "반복투여 4주 이상이면 TK 병행을 제안",
  },
  {
    id: "ex-recovery", sort: 2, mode: "auto", status: "on", origin: "manual",
    when: { category: "일반독성", match: "반복투여", minWeeks: 13 },
    do: [{ type: "recovery", groups: "ctrl_high", perSex: 5 }],
    note: "13주 이상이면 대조군·고용량군 회복군 기본",
  },
  {
    id: "ex-beagle", sort: 3, mode: "auto", status: "on", origin: "manual",
    when: { category: "일반독성", match: "반복투여", species: ["비글"] },
    do: [{ type: "eval", name: "심전도" }, { type: "eval", name: "안과검사" }],
    note: "비글 반복투여는 심전도·안과검사 기본",
  },
  {
    id: "ex-drf", sort: 4, mode: "suggest", status: "on", origin: "manual",
    when: { items: [REPEAT_13] },
    do: [{ type: "test", itemKey: DRF_4, before: true }],
    note: "반복투여 본시험 앞에 용량설정시험 제안",
  },
  {
    id: "ex-iv", sort: 5, mode: "auto", status: "on", origin: "manual",
    when: { category: "일반독성", routes: ["정맥(IV)"] },
    do: [{ type: "line", label: "정맥 투여", amount: 2_000_000 }],
    note: "정맥 투여는 투여 비용 줄 추가",
  },
  {
    id: "ex-genotox", sort: 6, mode: "auto", status: "on", origin: "manual",
    when: { items: [AMES], together: [CA, MN] },
    do: [{ type: "line", label: "유전독성 3종 묶음 할인", amount: -2_000_000 }],
    note: "유전독성 3종을 같이 맡기면 묶음 가격",
  },
];
