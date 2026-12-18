/**
 * 견적서 테스트 모드의 상황 목록 37개 (재설계 3단계, 2026-12-15 확정).
 * 상황마다 어떤 예시로 어느 화면에서 시작하는지, 무엇을 해 보면 되는지, 어떻게 나와야 맞는지를 적는다.
 * 첫 PR 에서 열 수 있는 상황은 open: true. 나머지는 다음 PR 에서 연다.
 */
import type { LabRequest, OrgRules, StdTest } from "./engine";
import { REQ_BARUN, REQ_DAON, REQ_GANA, REQ_MARU, REQ_SORA, RULES, RULES_ADJ, RULES_EMPTY, RULES_FULL, STD_LIST } from "./sample";

export type Level = "꼭" | "가끔" | "드묾";
export type Screen = "inbox" | "check" | "send";
export type Scenario = { id: string; request: LabRequest; rules: OrgRules; list: StdTest[]; rulesNote: string };

export const SCENARIOS: Record<string, Scenario> = {
  gana: { id: "gana", request: REQ_GANA, rules: RULES, list: STD_LIST, rulesNote: "비GLP는 표준가의 80%, 회복 기간 규칙 없음, 절사 10만원, VAT 10% 별도, 할인 한도 10%" },
  gana0: { id: "gana0", request: REQ_GANA, rules: RULES_EMPTY, list: STD_LIST, rulesNote: "조정 규칙 없음 (비GLP, 회복 기간 모두 비어 있음)" },
  daon: { id: "daon", request: REQ_DAON, rules: RULES, list: STD_LIST, rulesNote: "비GLP는 표준가의 80%, 절사 10만원, VAT 10% 별도, 할인 한도 10%" },
  daonAdj: { id: "daonAdj", request: REQ_DAON, rules: RULES_ADJ, list: STD_LIST, rulesNote: "기관 조정률 3%, 절사 10만원, VAT 10% 별도" },
  maru: { id: "maru", request: REQ_MARU, rules: RULES, list: STD_LIST, rulesNote: "비GLP는 표준가의 80%, 회복 기간 규칙 없음" },
  barun: { id: "barun", request: REQ_BARUN, rules: RULES_FULL, list: STD_LIST, rulesNote: "비GLP는 표준가의 80%, 회복 기간 1주 200만원" },
  sora: { id: "sora", request: REQ_SORA, rules: RULES_FULL, list: STD_LIST, rulesNote: "회복 기간 1주 200만원" },
};

export type Situation = {
  id: string;
  group: string;
  title: string;
  expect: string;
  level: Level;
  /** 첫 PR 에서 열 수 있는지 */
  open: boolean;
  scenario?: keyof typeof SCENARIOS;
  screen?: Screen;
  /** 화면에서 해 볼 일 */
  try?: string;
};

export const GROUPS = ["시작", "표준 시험 찾기 (독성)", "조정", "효력", "금액, 할인, 합계", "보내기와 이후", "기준이 쌓이는 것", "의뢰자 쪽"] as const;

export const SITUATIONS: Situation[] = [
  { id: "A1", group: "시작", level: "꼭", open: true, scenario: "daon", screen: "inbox", title: "받은 요청서로 시작 (요청서 칸이 다 채워짐)", expect: "요청서를 열면 초안이 이미 만들어져 있고, 확인할 곳만 표시됨", try: "다온제약 요청을 열어 보세요. 확인할 곳이 0곳이면 바로 미리보기로 갈 수 있어야 해요." },
  { id: "A2", group: "시작", level: "꼭", open: true, scenario: "maru", screen: "inbox", title: "요청서에 시험 종류만 있고 세부 칸이 비어 있음", expect: "표준 조건으로 초안이 만들어지고, 비어 있던 조건은 확인할 곳으로 표시됨", try: "동물종, 투여 경로, GLP 여부가 기관 기준으로 채워졌는지, 그 칸이 모두 확인할 곳에 나오는지 보세요." },
  { id: "A3", group: "시작", level: "꼭", open: false, title: "요청 없이 직접 만들기 (전화나 메일 문의)", expect: "의뢰처와 시험 종류만 넣으면 같은 흐름으로 초안이 만들어짐" },
  { id: "A4", group: "시작", level: "꼭", open: true, scenario: "gana", screen: "inbox", title: "한 요청에 여러 시험 (일반독성, 유전독성, 조제물분석, 안전성약리)", expect: "시험마다 줄이 생기고, 견적서 하나에 합계가 묶임", try: "가나바이오 요청의 시험 8줄이 한 견적서에 모였는지 보세요." },
  { id: "A5", group: "시작", level: "드묾", open: false, title: "같은 요청을 두 담당자가 동시에 엶", expect: "나중에 연 사람에게 누가 작업 중인지 보이고, 한쪽 내용이 덮어쓰이지 않음" },

  { id: "B1", group: "표준 시험 찾기 (독성)", level: "꼭", open: true, scenario: "gana", screen: "check", title: "기준에 있고 금액도 있는 시험", expect: "표준가가 그대로 들어가고 확인할 곳에 나오지 않음", try: "단회투여독성 4,600,000원이 확인할 곳 없이 들어갔는지 보세요." },
  { id: "B2", group: "표준 시험 찾기 (독성)", level: "꼭", open: true, scenario: "gana", screen: "check", title: "기준에 있지만 금액이 빈 시험", expect: "확인할 곳에 \"금액 없음\"으로 나오고, 그 자리에서 넣은 뒤 표준가로 저장할지 따로 물음", try: "Ames에 금액을 넣어 보세요. 표준가로 저장 칸은 꺼진 채로 시작해야 해요." },
  { id: "B3", group: "표준 시험 찾기 (독성)", level: "꼭", open: true, scenario: "gana", screen: "check", title: "기관 시험 목록에 아예 없는 시험", expect: "새 줄로 추가되고 금액 입력을 기다림, 시험 목록에 더할지 물음", try: "hERG 줄에 금액을 넣고 시험 목록에 더하기를 골라 보세요." },
  { id: "B4", group: "표준 시험 찾기 (독성)", level: "꼭", open: false, title: "동물종이나 투여 경로가 기준과 다름", expect: "조건별 표준가가 있으면 그 금액, 없으면 확인할 곳으로 표시됨" },
  { id: "B5", group: "표준 시험 찾기 (독성)", level: "가끔", open: false, title: "요청서 시험 이름이 기관 시험 이름과 다르게 적힘", expect: "가장 비슷한 기관 시험이 연결되고, 연결된 이름이 확인할 곳에 보임" },

  { id: "C1", group: "조정", level: "꼭", open: true, scenario: "gana", screen: "check", title: "Non-GLP 요청", expect: "기관이 정한 비GLP 방식(차감, 비율, 별도 금액)대로 계산되고 조정 줄로 보임", try: "용량결정(DRF) 2주 줄에 Non-GLP (표준가의 80%) -3,600,000원이 보이는지 보세요." },
  { id: "C2", group: "조정", level: "꼭", open: true, scenario: "sora", screen: "check", title: "회복군 포함, 제외, 기간 변경", expect: "회복군 줄이 더해지거나 빠지고, 기간에 따라 금액이 바뀜", try: "회복군 제외 요청이라 반복투여 4주에서 회복 2주분 4,000,000원이 빠져야 해요." },
  { id: "C3", group: "조정", level: "꼭", open: true, scenario: "gana", screen: "inbox", title: "TK 병행", expect: "TK 줄과 분석법 검증 줄이 함께 붙음", try: "요청서에 TK 병행만 적혀 있어도 TK와 분석법 검증 두 줄이 붙었는지 보세요." },
  { id: "C4", group: "조정", level: "꼭", open: true, scenario: "gana", screen: "inbox", title: "조제물분석 포함", expect: "조제물분석 줄이 붙음", try: "조제물분석 함량 줄이 붙었는지 보세요." },
  { id: "C5", group: "조정", level: "꼭", open: true, scenario: "gana0", screen: "check", title: "조정 규칙이 아직 없는 기관", expect: "조정은 빈 줄로 들어가고 확인할 곳으로 표시됨", try: "Non-GLP와 회복 기간이 둘 다 기준과 다른 조건으로 나오는지, 금액을 넣으면 사라지는지 보세요." },
  { id: "C6", group: "조정", level: "꼭", open: true, scenario: "barun", screen: "check", title: "조정이 여러 개 겹침 (Non-GLP와 회복군 변경 등)", expect: "정해진 계산 순서대로 계산되고, 줄마다 금액이 보임", try: "반복투여 4주: 35,000,000 + 회복 2주 늘림 4,000,000 = 39,000,000의 80%라서 Non-GLP -7,800,000원이 나와야 해요." },
  { id: "C7", group: "조정", level: "가끔", open: true, scenario: "gana", screen: "inbox", title: "용량설정시험 포함", expect: "용량설정 줄이 붙음 (보통 Non-GLP)", try: "요청서의 DRF 2주가 용량결정(DRF) 2주 줄로 연결되고 Non-GLP로 계산됐는지 보세요." },
  { id: "C8", group: "조정", level: "가끔", open: false, title: "투여 기간이 표준과 다름", expect: "사육일 차이만큼 조정 줄이 생김" },
  { id: "C9", group: "조정", level: "가끔", open: false, title: "동물 수나 군 수가 표준과 다름", expect: "차이만큼 조정 줄이 생기거나, 규칙이 없으면 확인할 곳으로 표시됨" },
  { id: "C10", group: "조정", level: "가끔", open: false, title: "조직병리 범위가 표준과 다름", expect: "조직병리 줄이 바뀌거나 확인할 곳으로 표시됨" },

  { id: "D1", group: "효력", level: "꼭", open: false, title: "효력 요청 (모델, 군, 기간, 평가지표가 있음)", expect: "설계에서 사용량이 나오고, 단가표로 합산한 금액에 기관 마진이 붙음" },
  { id: "D2", group: "효력", level: "가끔", open: false, title: "단가표에 없는 항목이 필요함", expect: "새 줄로 추가되고 금액 입력을 기다림, 단가표에 더할지 물음" },
  { id: "D3", group: "효력", level: "가끔", open: false, title: "효력 요청에 설계가 비어 있음", expect: "설계 칸이 확인할 곳으로 표시되고, 채우기 전에는 합계가 나오지 않음" },

  { id: "E1", group: "금액, 할인, 합계", level: "꼭", open: true, scenario: "daon", screen: "check", title: "할인 넣기 (금액 또는 비율)", expect: "할인 줄이 보이고 합계에 반영됨", try: "할인에 3,000,000원, 다음엔 비율 5%를 넣어 보세요. 할인 줄과 합계가 바로 바뀌어야 해요." },
  { id: "E2", group: "금액, 할인, 합계", level: "꼭", open: true, scenario: "daonAdj", screen: "check", title: "절사와 VAT", expect: "기관이 정한 단위로 절사되고, VAT 포함과 별도가 구분되어 보임", try: "조정률 3%로 55,620,000원이 되고, 10만원 단위 절사로 -20,000원, 공급가액 55,600,000원과 VAT 5,560,000원이 따로 보여야 해요." },
  { id: "E3", group: "금액, 할인, 합계", level: "가끔", open: true, scenario: "daon", screen: "check", title: "할인이 기관 한도를 넘음", expect: "넘었다는 표시가 나오고, 그대로 보낼지 다시 확인함", try: "할인에 7,000,000원(약 13%)을 넣고 미리보기에서 보내기를 눌러 보세요." },
  { id: "E4", group: "금액, 할인, 합계", level: "드묾", open: true, scenario: "daon", screen: "check", title: "조정과 할인 때문에 금액이 0원 이하가 됨", expect: "보내기 전에 막히고 이유가 보임", try: "할인에 60,000,000원을 넣어 보세요." },

  { id: "F1", group: "보내기와 이후", level: "꼭", open: true, scenario: "daon", screen: "send", title: "미리보기 후 보내기", expect: "견적 번호가 자동으로 붙고 파일과 기록이 남음", try: "보내기를 누르면 Q-2612-003이 붙고 보낸 기록이 남아야 해요." },
  { id: "F2", group: "보내기와 이후", level: "꼭", open: true, scenario: "gana", screen: "check", title: "보내지 않고 초안으로 두었다가 이어서 작업", expect: "넣었던 내용이 그대로 남아 있음", try: "금액 몇 개를 넣고 초안으로 두기를 누른 뒤 다시 열어 보세요. 새로고침해도 남아 있어야 해요." },
  { id: "F3", group: "보내기와 이후", level: "꼭", open: false, title: "수정 견적", expect: "번호 뒤에 -2가 붙고, 이전 견적과 바뀐 곳만 확인할 곳으로 나옴" },
  { id: "F4", group: "보내기와 이후", level: "가끔", open: false, title: "보낸 뒤 의뢰자가 조건을 바꿔 다시 요청", expect: "이전 견적을 바탕으로 수정 견적이 시작됨" },
  { id: "F5", group: "보내기와 이후", level: "드묾", open: false, title: "견적 거절 또는 기한 지남", expect: "상태가 바뀌고 목록에서 구분되어 보임" },

  { id: "G1", group: "기준이 쌓이는 것", level: "꼭", open: true, scenario: "gana", screen: "check", title: "견적서에서 넣은 금액을 표준가로 저장함", expect: "다음 견적부터 그 금액이 자동으로 들어감", try: "Ames에 금액을 넣고 표준가로 저장을 켠 채 보내세요. 보낸 뒤 같은 요청으로 다음 견적을 열면 Ames가 확인할 곳에 없어야 해요." },
  { id: "G2", group: "기준이 쌓이는 것", level: "꼭", open: true, scenario: "gana", screen: "check", title: "저장하지 않음을 고름", expect: "이번 견적에만 쓰이고 기준은 그대로", try: "표준가로 저장을 끈 채 보내세요. 다음 견적을 열면 그 시험이 다시 금액 없음으로 나와야 해요." },
  { id: "G3", group: "기준이 쌓이는 것", level: "가끔", open: false, title: "기준 금액이 바뀐 뒤 예전 초안을 엶", expect: "초안 금액은 그대로이고, 기준과 달라졌다는 표시가 나옴" },

  { id: "H1", group: "의뢰자 쪽", level: "꼭", open: true, scenario: "daon", screen: "send", title: "의뢰자가 받은 견적서를 봄", expect: "기관이 보낸 그대로 보이고, 다른 기관 견적과 비교 화면에 함께 나옴", try: "보낸 뒤 의뢰자 화면으로 보기를 눌러, 기관이 본 견적서와 금액과 줄이 같은지 보세요. 비교 화면은 다음 PR에서 붙여요." },
  { id: "H2", group: "의뢰자 쪽", level: "가끔", open: false, title: "의뢰자가 수정을 요청함", expect: "기관 쪽에 수정 요청이 보이고, 수정 견적으로 이어짐" },
];

export const situationOf = (id: string | null | undefined) => SITUATIONS.find((s) => s.id === id) ?? null;
