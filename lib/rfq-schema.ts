/**
 * 단추 표준 RFQ 스키마 — 3단계 위자드
 *
 * 설계 원칙: 특정 CRO 기준이 아니라 **국내 비임상 CRO 전체를 아우르는 합집합**.
 * 근거: 국내CRO_문의양식_조사_v0.1.md (켐온·센트럴바이오·Dt&CRO·바이오톡스텍·KIT·KTR)
 *      + 표준RFQ_양식_초안_v0.1.md
 *      + design_handoff_danchu/Danchu-RFQ.dc.html (화면 구조·흐름)
 *
 * phase 흐름: contact(순차 노출 6) → wizard(한 화면 한 질문 12) → detail(선택)
 * - 1단계(contact+wizard)만 제출해도 배포 가능 — Dt&CRO 수준의 간단함
 * - 2단계(detail)는 센트럴바이오·KIT 수준의 상세 변수를 선택 입력
 * 세부 조건 값의 키는 `${대분류}.${fieldId}`
 */

import { AREA_NAMES } from "./efficacy";
import { OTHER_AREAS } from "./other-areas";

export type FieldType =
  | "text"
  | "email"
  | "tel"
  | "date"
  | "textarea"
  | "select"
  | "radio"
  | "segmented"
  | "chips"
  | "checkbox"
  | "file"
  /** 참여 기관 지명 (승인된 기관 이름 목록에서 고름) */
  | "orgs";

export interface Field {
  id: string;
  type: FieldType;
  label?: string;
  required?: boolean;
  placeholder?: string;
  help?: string;
  options?: string[];
  /** 라벨 안의 특정 문구를 링크로 (동의 항목에서 약관·처리방침 연결) */
  link?: { text: string; href: string };
  /** 같은 분야의 다른 칸에 이 값 중 하나가 골라지면 필수 (분야 칸 전용. 예: PK 동물 시험이면 군 수) */
  requiredIf?: { field: string; anyOf: string[] };
}

export interface WizStep {
  eyebrow: string;
  q: string;
  sub?: string;
  fields: Field[];
}

export interface Group {
  title: string;
  desc?: string;
  fields: Field[];
}

export type Values = Record<string, string | string[] | boolean | undefined>;

/* ---------- 공통 옵션 (6개사 합집합) ---------- */

/** 동물종 — 켐온·센트럴바이오·바이오톡스텍 합집합 */
const SPECIES = ["마우스", "랫드", "누드마우스", "기니피그", "토끼", "개(비글)", "미니피그", "원숭이(영장류)", "기타"];
const RODENT = ["마우스", "랫드", "기니피그", "토끼"];

/** 투여경로 — 켐온(IV/IP/IM/SC/PO) + 센트럴(Infusion·뇌내) + 바이오톡스텍(복강·경피) 합집합 */
const ROUTES = [
  "경구(PO)",
  "정맥(IV)",
  "정맥 지속주입(Infusion)",
  "피하(SC)",
  "근육(IM)",
  "복강(IP)",
  "경피·피부",
  "점안",
  "흡입",
  "비강",
  "직장",
  "질",
  "뇌내",
  "관절강내",
  "이식",
  "기타",
];

/** 분석법 보유 — 바이오톡스텍 기준 확장 */
const ASSAY_OWNED = ["없음", "HPLC", "LC-MS", "LC-MS/MS", "GC-MS", "ELISA", "qPCR", "기타"];

/** GLP 적용 — 바이오톡스텍(4종) + KIT(7종) 합집합. 환경부는 2025-10 기후에너지환경부로 개편 */
const GLP = [
  "식약처(KGLP)",
  "OECD GLP",
  "US FDA GLP",
  "US EPA GLP",
  "기후에너지환경부·국립환경과학원",
  "농촌진흥청",
  "농림축산검역본부",
  "Non-GLP",
  "미정",
];

/** 항목별 GLP 여부 — KIT 시험의뢰서의 항목별 GLP/Non-GLP 체크 방식 */
const GLP_LEVEL: Field = { id: "glpLevel", type: "radio", label: "GLP 적용", options: ["GLP", "Non-GLP", "미정"] };
const yn = (id: string, label: string): Field => ({ id, type: "radio", label, options: ["포함", "미포함", "미정"] });

/** 시험 항목 대분류 (15) — 켐온 13분류 골격 + 바이오톡스텍 발암성 분리 + 센트럴 대체독성 */
export const CATS = [
  "일반독성",
  "발암성·종양원성",
  "유전독성",
  "생식발생독성",
  "항원성·면역독성",
  "국소독성",
  "국소내성",
  "안전성약리",
  "동물대체시험",
  "조제물분석",
  "PK/TK/ADME·생체시료분석",
  "효력시험(약효)",
  "환경유해성",
  "의료기기 생물학적 안전성",
  "기타(임상병리·조직병리 등)",
] as const;

export type Cat = (typeof CATS)[number];

/* ---------- 1단계 · 담당자 정보 (순차 노출) ---------- */

export const CONTACT: Field[] = [
  { id: "company", type: "text", label: "회사·기관명", required: true, placeholder: "(주)바이오벤처" },
  { id: "name", type: "text", label: "담당자 성명", required: true, placeholder: "홍길동" },
  { id: "dept", type: "text", label: "부서·직위", placeholder: "개발팀 · 팀장" },
  { id: "email", type: "email", label: "이메일", required: true, placeholder: "name@company.com" },
  { id: "phone", type: "tel", label: "휴대전화", placeholder: "010-0000-0000" },
  {
    id: "orgType",
    type: "select",
    label: "기관 유형",
    options: ["바이오벤처", "제약사", "화장품", "의료기기", "식품·건강기능식품", "화학·농약", "대학·연구소", "공공기관", "기타"],
  },
];

/* ---------- 2단계 · 위자드 (한 화면 한 질문) ---------- */

export const WIZ: WizStep[] = [
  {
    eyebrow: "의뢰 개요",
    q: "의뢰 목적이 무엇인가요?",
    fields: [{ id: "purpose", type: "radio", required: true, options: ["허가자료 제출용", "자체 연구용", "기타"] }],
  },
  {
    eyebrow: "의뢰 개요",
    q: "이번 요청의 성격은 무엇인가요?",
    sub: "예산 검토나 비교 견적도 정상 요청이에요. 기관이 회신 내용을 맞추는 데 쓰이며, 전달 여부에는 영향이 없어요.",
    fields: [{ id: "intent", type: "radio", required: true, options: ["발주 예정", "비교 견적", "예산 검토"] }],
  },
  {
    eyebrow: "의뢰 개요",
    q: "개발 분야를 선택해 주세요",
    fields: [
      {
        id: "devField",
        type: "select",
        options: [
          "의약품(합성)",
          "의약품(바이오·생물학적제제)",
          "의약품(천연물)",
          "백신",
          "세포·유전자치료제",
          "의약외품",
          "화장품",
          "의료기기",
          "건강기능식품",
          "식품·식품첨가물",
          "동물용의약품",
          "농약·작물보호제",
          "일반화학물질",
          "생활화학제품",
          "LMO(유전자변형생물체)",
          "기타",
        ],
      },
    ],
  },
  {
    eyebrow: "의뢰 개요",
    q: "어디에 제출할 자료인가요?",
    sub: "복수 선택",
    fields: [
      {
        id: "authority",
        type: "chips",
        options: [
          "식약처(MFDS)",
          "기후에너지환경부·국립환경과학원",
          "농촌진흥청",
          "농림축산검역본부",
          "US FDA",
          "US EPA",
          "EMA",
          "PMDA(일본)",
          "NMPA(중국)",
          "OECD 국가",
          "기타",
        ],
      },
    ],
  },
  {
    eyebrow: "의뢰 개요",
    q: "시험물질명을 입력해 주세요",
    sub: "기밀이 필요하면 코드명도 돼요.",
    fields: [{ id: "substance", type: "text", required: true, placeholder: "DC-101" }],
  },
  {
    eyebrow: "일정·예산",
    q: "언제 착수하고 싶으신가요?",
    fields: [{ id: "start", type: "select", options: ["1개월 이내", "1~3개월", "3~6개월", "6개월 이후", "미정"] }],
  },
  {
    eyebrow: "일정·예산",
    q: "견적 회신은 언제까지 필요하세요?",
    sub: "비워 두면 접수일에서 평일 기준 7일 뒤로 정해요. 공휴일은 별도로 반영하지 않아요. 기한 전에 회신을 마감해 드리지 않으니, 급하면 기한을 짧게 정해 주세요.",
    fields: [{ id: "replyBy", type: "date" }],
  },
  {
    eyebrow: "일정·예산",
    q: "예산 범위가 있나요?",
    sub: "없으면 미정을 골라 주세요. 예산은 기관에 전달하지 않아요.",
    fields: [
      {
        id: "budget",
        type: "select",
        options: ["1천만 원 미만", "1천만~3천만 원", "3천만~5천만 원", "5천만~1억 원", "1~3억 원", "3억 원 이상", "미정·비공개"],
      },
    ],
  },
  {
    eyebrow: "일정·예산",
    q: "몇 곳의 견적을 받을까요?",
    sub: "분야가 맞는 기관에 참여 안내가 가고, 요약을 보고 참여한 기관이 견적을 써요. 자리는 먼저 참여한 순서로 차요. 전체를 고르면 참여한 기관 모두가 견적을 보내요.",
    fields: [{ id: "croCount", type: "segmented", required: true, options: ["3곳", "5곳", "전체"] }],
  },
  {
    eyebrow: "일정·예산",
    q: "꼭 포함하고 싶은 기관이 있나요?",
    sub: "선택 사항이에요. 지명한 기관 몫의 자리는 참여 결정 기한까지 비워 둬요. 지명한 기관이 불참하거나 기한까지 정하지 않으면 그 자리는 먼저 참여한 다른 기관에 돌아가요. 지명 기관의 참여 결과는 요청 화면에서 볼 수 있어요.",
    fields: [
      { id: "nominees", type: "orgs", label: "지명 기관" },
      {
        id: "nomineesOnly",
        type: "checkbox",
        label: "지명 기관에만 안내",
        help: "켜면 분야가 맞는 다른 기관에는 참여 안내를 보내지 않아요. 지명한 기관이 참여하지 않으면 받는 견적이 줄어들 수 있어요. 지명 기관을 고른 경우에만 적용돼요.",
      },
    ],
  },
  {
    eyebrow: "일정·예산",
    q: "기밀 등급을 선택해 주세요",
    sub: "회사명과 담당자 연락처는 모든 요청에서 선정한 기관에만 공개돼요. CDA를 선택하면 첨부파일도 기관별 체결 확인 후 공개해요.",
    fields: [
      { id: "confid", type: "radio", required: true, options: ["일반", "CDA 필요 (단추 표준 CDA)", "자체 CDA 사용"] },
    ],
  },
  {
    eyebrow: "시험 항목",
    q: "필요한 시험 항목을 모두 선택해 주세요",
    fields: [{ id: "categories", type: "chips", required: true, options: [...CATS] }],
  },
  {
    eyebrow: "시험 항목",
    q: "추가로 알려주실 내용이 있나요?",
    fields: [
      {
        id: "notes",
        type: "textarea",
        placeholder: "개발 단계, 예상 임상 설계, 참고할 선행 시험, 특이 요구사항 등 자유롭게 적어 주세요.",
        help: "이메일·전화번호·링크는 기관을 선정하기 전까지 기관 화면에서 가려져요.",
      },
    ],
  },
  {
    eyebrow: "마지막 단계",
    q: "동의가 필요해요",
    sub: "요청 내용이 어디까지 전달되는지 확인한 뒤 각각 동의해 주세요.",
    fields: [
      {
        id: "agreePrivacy",
        type: "checkbox",
        label: "견적 요청 처리를 위한 개인정보 수집·이용에 동의합니다.",
        help: "항목: 회사명, 담당자 성명·이메일, 선택 입력 항목. 목적: 요청 접수, 기관 전달, 비교표 제공, 계약 진행 확인. 보유 기간: 접수일부터 3년. 동의하지 않으면 요청을 보낼 수 없습니다.",
        required: true,
        link: { text: "개인정보 수집·이용", href: "/privacy" },
      },
      {
        id: "agreeTerms",
        type: "checkbox",
        label: "이용약관에 동의합니다.",
        required: true,
        link: { text: "이용약관", href: "/terms" },
      },
      {
        id: "agreeShare",
        type: "checkbox",
        label: "요청 내용을 기관에 제공하고, 제가 선정한 기관에 회사명과 담당자 연락처를 제공하는 것에 동의합니다.",
        help: "제공받는 자: 시험 분야가 맞는 기관과 지명한 기관(단추가 요청마다 골라 안내하는 등록 기관 포함), 이용자가 선정한 기관. 제공 항목: 참여 안내에는 기관 유형, 시험 분야와 항목, 제출처, 희망 일정, 기밀 등급 같은 요약만 담고, 참여한 기관에 시험물질명(코드명 가능), 의뢰 내용과 시험 조건, 첨부파일(CDA 등급은 체결 확인 후)을 제공합니다. 선정한 기관에는 회사명과 담당자 성명·이메일·휴대전화를 추가로 제공합니다. 단추는 CDA를 체결해도 선정 전에는 회사명과 연락처를 제공하지 않습니다. 다만 의뢰자가 기관과 직접 CDA를 체결하면(자체 CDA 포함) CDA 문서에 적힌 회사명은 그 기관에 전달됩니다. 이용 목적: 견적 산출과 회신, 선정 후 계약 협의. 보유 기간: 각 기관의 개인정보처리방침에 따릅니다. 동의하지 않을 수 있으나, 이 경우 견적 요청을 보낼 수 없습니다.",
        required: true,
      },
    ],
  },
];

/* ---------- 3단계 · 공통 상세 조건 ---------- */
/* 바이오톡스텍 "00.기본사항" 공통 블록 + KIT 시험의뢰서 계약 단계 항목 + 센트럴바이오 분석 조건 */

/**
 * 요청서 시험물질 단계의 팁 (2026-10-27 대표 승인 문구).
 * "조건부 가능"은 기관이 회신에서 답할 몫이라 단추가 미리 거르지 않는다. 대신 기관이 착수 전에 흔히 요청하는 자료를 미리 알려 준다.
 */
export const SUBSTANCE_TIP = {
  lead: "기관은 착수 전에 보통 이런 자료를 요청해요. 미리 준비하면 회신이 빨라요.",
  items: ["시험물질 성상, 순도, 보관 조건 (시험성적서가 있으면 함께)", "녹이거나 섞는 방법 (부형제, 최고 농도)", "조제물 농도를 확인할 분석법"],
} as const;

export const STEP2: Group[] = [
  {
    title: "시험물질·투여 조건",
    desc: "한 번 입력하면 선택한 모든 시험에 적용돼요.",
    fields: [
      { id: "route", type: "select", label: "시험 투여경로", options: ROUTES },
      { id: "clinRoute", type: "select", label: "임상 예정 투여경로", options: ROUTES, help: "시험 투여경로와 다를 경우" },
      {
        id: "clinDuration",
        type: "select",
        label: "임상 예정 투여기간",
        options: ["단회", "2주 이내", "1개월 이내", "3개월 이내", "6개월 이내", "6개월 초과·만성", "미정"],
        help: "반복투여독성 기간을 정하는 근거가 돼요.",
      },
      {
        id: "storage",
        type: "select",
        label: "시험물질 보관조건",
        options: ["실온", "냉장(2~8℃)", "냉동(-20℃)", "초저온(-70℃ 이하)", "기타"],
      },
      { id: "amount", type: "text", label: "시험물질 보유량", placeholder: "예: 50 g" },
    ],
  },
  {
    title: "분석법·표준품",
    fields: [
      { id: "assayMethod", type: "select", label: "함량분석법 보유", options: ASSAY_OWNED },
      { id: "bioMethod", type: "select", label: "생체시료 분석법 보유", options: ASSAY_OWNED },
      { id: "standards", type: "radio", label: "표준품·내부표준품 제공", options: ["가능", "불가", "미정"] },
    ],
  },
  {
    title: "규제·산출물",
    fields: [
      {
        id: "guideline",
        type: "chips",
        label: "시험법 가이드라인",
        options: ["식약처", "OECD", "ICH", "국립환경과학원", "농촌진흥청", "US FDA", "US EPA", "ISO", "기타"],
      },
      { id: "glp", type: "chips", label: "적용 GLP", options: GLP },
      { id: "reportLang", type: "chips", label: "보고서 원문 언어", options: ["국문", "영문", "일문"] },
      { id: "reportTrans", type: "chips", label: "번역보고서 언어", options: ["국문", "영문", "일문", "없음"] },
      { id: "draftDue", type: "date", label: "보고서 초안 제출 희망일" },
      { id: "send", type: "radio", label: "SEND 데이터셋 필요", options: ["필요", "불필요", "미정"] },
      { id: "sendPurpose", type: "select", label: "SEND 전환 목적", options: ["IND", "NDA·BLA", "ANDA", "기타"] },
    ],
  },
  {
    title: "계약·운영 조건",
    desc: "KIT 등 일부 기관은 견적 단계에서 함께 확인해요.",
    fields: [
      { id: "archive", type: "select", label: "자료 보관기간", options: ["3년", "5년", "10년", "기타", "미정"] },
      { id: "residual", type: "radio", label: "잔여 시험물질 처리", options: ["반환", "폐기", "미정"] },
      { id: "multisite", type: "radio", label: "다지점시험", options: ["해당 없음", "수행 예정", "미정"] },
      { id: "managerName", type: "text", label: "시험관리자 성명", placeholder: "의뢰 담당자와 다를 경우" },
      { id: "managerEmail", type: "email", label: "시험관리자 이메일", placeholder: "manager@company.com" },
      {
        id: "coa",
        type: "file",
        label: "파일 첨부 (COA, 시험물질 자료 등)",
        placeholder: "PDF, 이미지, 문서 · 파일당 20MB 이하",
        help: "파일은 임시 저장되지 않아, 화면을 닫으면 다시 선택해야 해요.",
      },
      // 요청서와 함께 또는 참여한 기관에 따로 보낼 자료 (시안 v7 r-new3 "함께 보낼 자료"). 요청서 3단계에서만 보인다
      { id: "sendWith", type: "chips", label: "함께 보낼 자료", options: ["시험물질 CoA", "분석법 자료"] },
    ],
  },
];

/* ---------- 3단계 · 대분류별 세부 조건 ---------- */

/** PK 동물 시험 항목. 이 중 하나를 고르면 군 수·군당 마릿수가 필수다 (2026-11-21 사용자 결정, 검체 수 = 군 × 마릿수 × 시점) */
export const PK_ANIMAL_ITEMS = ["PK(약물동태)", "TK(독성동태)", "ADME", "물질수지", "조직분포", "배설"];
const PK_ANIMAL = { field: "items", anyOf: PK_ANIMAL_ITEMS };

export const DETAILS: Record<Cat, Field[]> = {
  일반독성: [
    {
      id: "items",
      type: "chips",
      label: "시험 종류",
      options: [
        "단회(급성)투여독성",
        "급성경피독성",
        "용량결정(DRF) 1주",
        "용량결정(DRF) 2주",
        "용량결정(DRF) 4주",
        "반복투여 1주",
        "반복투여 2주",
        "반복투여 4주",
        "반복투여 13주",
        "반복투여 26주",
        "반복투여 39주",
        "반복투여 52주",
        "단회 흡입독성",
        "반복 흡입 2주",
        "반복 흡입 28일",
        "반복 흡입 90일",
        "발육기동물 독성",
        "기타",
      ],
    },
    { id: "species", type: "chips", label: "동물종", options: SPECIES },
    { id: "method", type: "chips", label: "시험법·가이드라인 (알면 선택)", options: ["OECD TG 420 고정용량법", "OECD TG 423 급성독성등급법", "OECD TG 425 상하법", "용량증량(DE)법", "최대투여량(Limit test)", "ICH M3 단회 설계", "OECD TG 407 (28일)", "OECD TG 408 (90일)", "OECD TG 409 (비설치류 90일)", "ICH M3/S4 반복투여", "MFDS 독성시험기준", "기관 추천"] },
    { id: "recovery", type: "select", label: "회복시험", options: ["없음", "2주", "4주", "기타", "미정"], help: "투여를 멈춘 뒤 독성 변화가 회복되는지 봐요. 대조군과 고용량군에 둬요. 회복 동물을 어떻게 지정하는지는 기관마다 다르므로 회신에서 확인하세요." },
    { ...yn("tk", "TK 병행"), help: "독성시험 동물의 혈중 농도를 측정해 실제 노출량을 확인해요. 허가 제출용 반복투여독성에는 보통 병행해요." },
    { ...yn("formulation", "조제물분석 포함"), help: "투여 조제물의 함량·균질성·안정성 확인. GLP 독성시험에 따라와요." },
    { ...yn("doseRange", "용량설정시험 포함"), help: "본시험 용량을 정하기 위한 예비시험(DRF)이에요. 보통 Non-GLP로 수행해요." },
    yn("histopath", "조직병리 포함"),
    { id: "interval", type: "select", label: "투여 간격", options: ["매일", "주 5회", "주 3회", "주 1회", "격일", "기타"] },
    { id: "doses", type: "text", label: "총 투여 횟수", placeholder: "예: 28회" },
    GLP_LEVEL,
  ],
  "발암성·종양원성": [
    {
      id: "items",
      type: "chips",
      label: "시험 종류",
      options: ["장기발암성(2년)", "단기발암성(rasH2 Tg)", "종양원성 26주", "종양원성 52주", "기타"],
    },
    { id: "species", type: "chips", label: "동물종", options: ["랫드", "마우스", "rasH2 Tg 마우스", "기타"] },
    yn("doseRange", "용량설정시험 포함"),
    GLP_LEVEL,
  ],
  유전독성: [
    {
      id: "items",
      type: "chips",
      label: "시험 항목",
      options: [
        "복귀돌연변이(Ames, TG 471)",
        "염색체이상 in vitro(TG 473)",
        "소핵 in vitro(TG 487)",
        "소핵 in vivo(마우스)",
        "소핵 in vivo(랫드)",
        "MLA 마우스림프종(TG 490)",
        "Comet(TG 489)",
        "Pig-a",
        "기타",
      ],
    },
    { id: "species", type: "chips", label: "동물종 (in vivo)", options: ["마우스", "랫드", "기타"] },
    yn("exposure", "노출증명 포함"),
    yn("formulation", "조제물분석 포함"),
    GLP_LEVEL,
  ],
  생식발생독성: [
    {
      id: "segment",
      type: "chips",
      label: "단계",
      options: [
        "수태능·초기배발생(Seg. I)",
        "배·태자발생 예비(DRF)",
        "배·태자발생 예비(pEFD)",
        "배·태자발생(Seg. II)",
        "출생전후발생(Seg. III)",
        "생식발생 스크리닝",
        "확장 1세대·2세대 생식독성",
        "기타",
      ],
    },
    { id: "species", type: "chips", label: "동물종", options: ["랫드", "마우스", "토끼", "기타"] },
    yn("doseRange", "용량설정시험 포함"),
    yn("tk", "TK 병행"),
    yn("formulation", "조제물분석 포함"),
    GLP_LEVEL,
  ],
  "항원성·면역독성": [
    {
      id: "items",
      type: "chips",
      label: "시험 항목",
      options: [
        "ASA(능동전신아나필락시스)",
        "PCA(수동피부아나필락시스)",
        "피부감작성 GPMT",
        "피부감작성 Buehler",
        "피부감작성 LLNA",
        "세포매개성 면역독성",
        "체액성 면역독성(TDAR)",
        "면역표현형(Immunophenotyping)",
        "사이토카인 방출",
        "기타",
      ],
    },
    { id: "species", type: "chips", label: "동물종", options: ["마우스", "랫드", "기니피그", "기타"] },
    GLP_LEVEL,
  ],
  국소독성: [
    {
      id: "items",
      type: "chips",
      label: "시험 항목",
      options: [
        "피부 1차 자극",
        "누적첩포 자극",
        "안점막 자극(세안군 적용)",
        "안점막 자극(세안군 비적용)",
        "구강점막 자극",
        "광독성",
        "광감작성",
        "기타",
      ],
    },
    { id: "species", type: "chips", label: "동물종", options: ["토끼", "기니피그", "마우스", "랫드", "기타"] },
    GLP_LEVEL,
  ],
  국소내성: [
    { id: "species", type: "chips", label: "동물종", options: ["마우스", "랫드", "토끼", "개(비글)", "기타"] },
    { id: "site", type: "text", label: "투여 부위", placeholder: "예: 정맥 주위, 근육" },
    { id: "mode", type: "radio", label: "수행 방식", options: ["단독 시험", "일반독성시험에 포함", "기관 제안"], help: "임상 경로의 국소내성은 일반독성시험 안에서 평가하는 것이 원칙이에요. 임상 제형으로 투여 부위를 조직병리 검사하면 별도 시험을 생략할 수 있어요." },
    GLP_LEVEL,
  ],
  안전성약리: [
    {
      id: "items",
      type: "chips",
      label: "시험 항목",
      options: [
        "중추신경계(Irwin test)",
        "중추신경계(FOB)",
        "호흡기계(Whole body plethysmography)",
        "심혈관계(Telemetry)",
        "hERG(in vitro)",
        "의존성 · 자가투여",
        "의존성 · 약물변별",
        "의존성 · 금단 평가",
        "의존성 · 조건장소선호",
        "보조시험(기타)",
      ],
    },
    { id: "species", type: "chips", label: "동물종", options: ["마우스", "랫드", "기니피그", "개(비글)", "미니피그", "원숭이(영장류)", "기타"] },
    GLP_LEVEL,
  ],
  동물대체시험: [
    {
      id: "items",
      type: "chips",
      label: "시험 항목 (OECD TG)",
      options: [
        "피부자극 인체피부모델(TG 439)",
        "피부부식 인체피부모델(TG 431)",
        "피부부식 막희석(TG 435)",
        "안자극 각막모델(TG 492)",
        "안자극 BCOP(TG 437)",
        "피부흡수(TG 428)",
        "광독성 3T3 NRU(TG 432)",
        "ROS 광반응성(TG 495)",
        "광독성 재구성 표피(TG 498)",
        "피부감작 DPRA(TG 442C)",
        "피부감작 KeratinoSens(TG 442D)",
        "피부감작 h-CLAT(TG 442E)",
        "피부감작 LLNA:BrdU-ELISA(TG 442B)",
        "기타",
      ],
    },
    GLP_LEVEL,
  ],
  조제물분석: [
    { id: "items", type: "chips", label: "분석 항목", options: ["함량", "균질성", "안정성", "검량선", "기타"] },
    { id: "method", type: "chips", label: "분석 플랫폼", options: ["HPLC", "LC-MS", "LC-MS/MS", "GC-MS", "ELISA", "기타"] },
    { id: "methodProvided", type: "radio", label: "분석법 제공", options: ["제공", "미제공", "개발 필요"] },
    { id: "standards", type: "radio", label: "표준품 제공", options: ["가능", "불가", "미정"] },
    { id: "count", type: "text", label: "대상 물질 수", placeholder: "예: 2종(원물질 + 대사체)" },
    GLP_LEVEL,
  ],
  "PK/TK/ADME·생체시료분석": [
    {
      id: "items",
      type: "chips",
      label: "시험 종류",
      options: [
        "PK(약물동태)",
        "TK(독성동태)",
        "ADME",
        "체외 대사 안정성·종간 비교",
        "혈장단백결합",
        "CYP 반응 표현형",
        "CYP 억제",
        "CYP 유도",
        "수송체(기질·억제)",
        "물질수지",
        "조직분포",
        "배설",
        "대사체 프로파일링",
        "생체시료 분석법 개발",
        "분석법 검증(Partial)",
        "분석법 검증(Full)",
        "검체 분석",
        "항약물항체(ADA) 분석",
        "기타",
      ],
    },
    { id: "species", type: "chips", label: "동물종", options: SPECIES },
    { id: "design", type: "chips", label: "설계", options: ["단회", "반복"] },
    // 검체 수 = 군 수 × 군당 마릿수 × 채혈 시점 × 검체 종류. 견적서가 이 두 칸으로 기관 표준 군을 맞춘다 (2026-11-21 사용자 결정)
    { id: "groupCount", type: "text", label: "군 수", placeholder: "예: 2 (IV 1군, PO 1군)", requiredIf: PK_ANIMAL },
    { id: "perGroup", type: "text", label: "군당 마릿수", placeholder: "예: 3", requiredIf: PK_ANIMAL },
    {
      id: "matrix",
      type: "chips",
      label: "검체(Matrix)",
      options: ["혈장", "혈청", "전혈", "뇨", "분변", "담즙", "조직", "뇌척수액", "기타"],
    },
    {
      id: "anticoag",
      type: "select",
      label: "항응고제",
      options: ["헤파린", "EDTA-K2", "EDTA-K3", "구연산나트륨", "없음", "미정"],
    },
    {
      id: "instrument",
      type: "select",
      label: "분석 장비",
      options: ["LC-MS/MS", "HPLC", "ELISA", "qPCR", "LSC(방사능)", "기타", "미정"],
    },
    { id: "sampling", type: "text", label: "채혈 시기·횟수", placeholder: "예: 0.5, 1, 2, 4, 8, 24h · 총 6회" },
    GLP_LEVEL,
  ],
  "효력시험(약효)": [
    { id: "items", type: "chips", label: "질환 영역", options: [...AREA_NAMES], help: "영역마다 회신 행이 하나씩 생겨요." },
    { id: "method", type: "text", label: "질환 모델", placeholder: "예: DSS 유도 대장염. 모르면 비워 둬도 돼요 (기관 제안)" },
    { id: "species", type: "chips", label: "동물종", options: [...RODENT, "누드마우스", "개(비글)", "미니피그", "원숭이(영장류)", "세포·조직(체외)", "기관 제안"] },
    { id: "groups", type: "text", label: "희망 군 수와 군당 마릿수", placeholder: "예: 5군, 군당 8마리. 모르면 비워 둬도 돼요", help: "기관 제안에 맡기면 기관마다 설계가 달라져 비교가 어려워질 수 있어요." },
    { id: "positive", type: "radio", label: "양성 대조군", options: ["필요", "불필요", "기관 제안"] },
    { id: "duration", type: "text", label: "투여 기간", placeholder: "예: 2주, 1일 1회" },
    { id: "endpoints", type: "textarea", label: "꼭 필요한 평가 지표", placeholder: "예: 체중, 질병활성지수, 대장 길이, 조직 점수, 사이토카인" },
    { id: "pilot", type: "radio", label: "예비시험", options: ["필요", "불필요", "기관 제안"] },
    { id: "use", type: "select", label: "자료의 용도", options: ["내부 판단 (후보물질 선별·용량 탐색)", "허가·임상시험계획 제출", "학술지 게재 (건강기능식품 기능성 등)", "투자 유치·기술 이전", "기타"], help: "용도에 따라 보고서 형식과 기관에 요구할 것이 달라져요." },
    GLP_LEVEL,
  ],
  환경유해성: [
    {
      id: "items",
      type: "chips",
      label: "시험 항목 (OECD TG)",
      options: [
        "조류 생장저해(TG 201)",
        "물벼룩 급성 유영저해(TG 202)",
        "물벼룩 번식(TG 211)",
        "어류 급성독성(TG 203)",
        "어류 초기생활단계(TG 210)",
        "지렁이 급성독성(TG 207)",
        "육상식물 생장(TG 208)",
        "꿀벌 급성독성(TG 213·214)",
        "n-옥탄올/물 분배계수(TG 107·117)",
        "생분해성(TG 301)",
        "가수분해(TG 111)",
        "흡착·탈착(TG 106)",
        "기타",
      ],
    },
    { id: "fish", type: "text", label: "어종", placeholder: "예: 송사리(Oryzias latipes)" },
    GLP_LEVEL,
  ],
  "의료기기 생물학적 안전성": [
    {
      id: "items",
      type: "chips",
      label: "ISO 10993 항목",
      options: [
        "세포독성(10993-5)",
        "감작성(10993-10)",
        "자극성·피내반응(10993-23)",
        "급성전신독성(10993-11)",
        "아급성·아만성독성(10993-11)",
        "만성독성(10993-11)",
        "유전독성(10993-3)",
        "발암성(10993-3)",
        "생식발생독성(10993-3)",
        "이식(10993-6)",
        "혈액적합성(10993-4)",
        "발열성(10993-11)",
        "화학적 특성 분석(10993-18)",
        "허용가능한계 설정(10993-17)",
        "기타",
      ],
    },
    {
      id: "extract",
      type: "select",
      label: "추출 조건",
      options: ["표준(37℃ 72h)", "50℃ 72h", "70℃ 24h", "121℃ 1h", "가혹", "기타", "미정"],
    },
    { id: "device", type: "text", label: "기기 분류·접촉 부위·기간", placeholder: "예: 2등급, 점막 접촉, 24h 미만" },
    GLP_LEVEL,
  ],
  "기타(임상병리·조직병리 등)": [
    {
      id: "items",
      type: "chips",
      label: "분석 항목",
      // 앞의 10개는 개별 분석(Other) 카테고리 (lib/study-kinds.ts OTHER_AREAS, 2026-10-30). 뒤는 가이드라인 찾기가 고르는 기존 항목
      options: [...OTHER_AREAS, "조직교차반응성(인체 조직)", "인체첩포시험", "병리 피어리뷰", "다지점시험", "위탁 보관", "기타"],
    },
    { id: "samples", type: "text", label: "시료 종류와 수", placeholder: "예: 랫드 혈청, 40개" },
    { id: "desc", type: "textarea", label: "받고 싶은 분석", placeholder: "예: 혈장 내 염증성 마커를 측정하고 싶어요." },
  ],
};

/**
 * 요청 접수 때 의뢰자가 동의한 문구의 판. payload.consentVersion 으로 요청마다 남긴다.
 * 약관(app/terms)·개인정보처리방침(app/privacy)·요청 내용 제공 동의(agreeShare) 문구를 바꾸면 함께 올린다.
 * 2026-10-16: 제공받는 자에 단추가 요청마다 골라 전달하는 등록 기관(운영자 관리 기관)을 더했다 (약관·방침 v1.1)
 * 2026-10-17: 동의 문구에 제공받는 자·항목·목적·보유 기간·거부 시 불이익을 적고, 회사명·연락처는 선정한 기관에만(CDA 체결과 무관),
 *             실시간 비교표(제출 즉시 표시, 기한 전 선정), 기관 PDF 옮겨 적기 표시, 제5조 이용요금을 약관·방침 v1.1 에 반영했다
 * 2026-10-20: 참여 선택형(0023). 약관 v1.1 제2조·제4조에 참여 안내(요약만)와 참여(요청서 전체 공개), 견적 자리, 지명 기관 예약,
 *             "지명 기관에만 안내", 제5조에 기관 수수료는 기관이 직접 참여한 요청에 제출한 견적에만. 동의 도움말의 제공 항목을 요약과 참여 뒤로 나눴다.
 *             기관 쪽 조건 판은 lib/request-policy.ts CRO_TERMS_VERSION 이 따로 관리한다
 *             같은 날 (2026-10-20 결정 1~3, 0025) 시행 전인 v1.1 문구를 고쳤다: 실시간 비교표·기한 전 선정 대신 비교표 공개 뒤 선정,
 *             공개 전에는 진행 숫자와 지명 기관 참여 여부만, 불참 취소, 계약 보고 확인(7일 뒤 자동 확정). v1.1 이 아직 배포 전이라 판은 그대로 둔다
 * 2026-10-21: 대표 결정 2·3·5. 약관 v1.1 제4조 제7항에서 의뢰자 요청에 따른 기한 전 회신 마감을 없애고, 비교표가 열린 뒤 기한 연장·견적 수정이 없다는 것을 더했다.
 *             개인정보처리방침 v1.1 1항·2항·4항에 선정한 기관의 담당자 연락처를 의뢰자에게 제공한다는 것을 더했다 (의뢰자 연락처를 선정한 기관에 주는 것은 그대로).
 *             약관·방침의 판(v1.1)과 시행일(2026-11-16)은 그대로 두고, 요청마다 남는 동의 판만 올린다. 이 값을 비교하는 검사는 없다 (기록용, lib/rfq-create.ts)
 * 2026-10-28: 약관·방침 문구 정리(사용자 승인 시안). 조건은 그대로. 용어 "참여 CRO" → "기관", 약관 제12~14조(회원·이용 제한·알림) 신설,
 *             제8조 참고 자료·고의·중과실 단서, 방침에 가입·문의 항목, 보관 국가 서울로 정정, 국외 이전 상세, 쿠키 항을 더했다.
 *             이용 제한이 불리한 변경이라 약관 시행일만 2026-11-27로 미뤘다 (방침은 2026-11-16 그대로)
 */
export const CONSENT_VERSION = "2026-10-28";

export const DEFAULT_VALUES: Values = { croCount: "3곳", confid: "일반", categories: [] };

/** 전체 진행 스텝 수 = 담당자 6 + 위자드 12 */
export const TOTAL_STEPS = CONTACT.length + WIZ.length;

export function filled(values: Values, id: string): boolean {
  const v = values[id];
  return Array.isArray(v) ? v.length > 0 : typeof v === "string" ? v.trim().length > 0 : v === true;
}

/** 서버 제출 전 필수 검증 — 첫 누락 항목의 안내 문구 반환 */
export function validateRequired(values: Values): string {
  for (const f of CONTACT) {
    if (f.required && !filled(values, f.id)) return `필수 항목을 확인해 주세요: ${f.label}`;
  }
  if (!["3곳", "5곳", "전체"].includes(String(values.croCount))) return "받을 견적 수를 선택해 주세요.";
  if (!["일반", "CDA 필요 (단추 표준 CDA)", "자체 CDA 사용"].includes(String(values.confid))) return "정보 공개 방식을 선택해 주세요.";
  if (!["발주 예정", "비교 견적", "예산 검토"].includes(String(values.intent))) return "이번 요청의 성격을 선택해 주세요.";
  if (Array.isArray(values.categories) && values.categories.some((c) => !CATS.includes(c as Cat))) return "시험 항목을 다시 선택해 주세요.";
  const email = values.email;
  if (typeof email === "string" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return "이메일 형식을 확인해 주세요.";
  }
  for (const step of WIZ) {
    for (const f of step.fields) {
      if (f.required && !filled(values, f.id)) return `필수 항목을 확인해 주세요: ${f.label || step.q}`;
    }
  }
  return detailRequired(values)[0]?.message ?? "";
}

/** 분야 칸 중 지금 조건부 필수(requiredIf)가 켜진 칸 */
export function activeRequired(cat: Cat, values: Values): Field[] {
  return (DETAILS[cat] ?? []).filter((f) => {
    if (!f.requiredIf) return false;
    const on = values[`${cat}.${f.requiredIf.field}`];
    return (Array.isArray(on) ? on : typeof on === "string" ? [on] : []).some((v) => f.requiredIf!.anyOf.includes(v));
  });
}

/** 조건부 필수 칸 중 비었거나 숫자가 없는 칸. 고른 분야만 본다 */
export function detailRequired(values: Values): { key: string; message: string }[] {
  const cats = Array.isArray(values.categories) ? values.categories.filter((c): c is Cat => CATS.includes(c as Cat)) : [];
  const out: { key: string; message: string }[] = [];
  for (const cat of cats) {
    for (const f of activeRequired(cat, values)) {
      const v = values[`${cat}.${f.id}`];
      if (typeof v !== "string" || !/\d/.test(v)) out.push({ key: `${cat}.${f.id}`, message: `필수 항목을 확인해 주세요: ${cat} · ${f.label}` });
    }
  }
  return out;
}

/** id → 사람이 읽는 라벨 (메일 본문·관리용) */
export function labelMap(): Record<string, string> {
  const m: Record<string, string> = {};
  for (const f of CONTACT) m[f.id] = f.label || f.id;
  for (const s of WIZ) for (const f of s.fields) m[f.id] = f.label || s.q;
  for (const g of STEP2) for (const f of g.fields) m[f.id] = f.label || f.id;
  for (const cat of CATS) for (const f of DETAILS[cat]) m[`${cat}.${f.id}`] = `${cat} · ${f.label}`;
  // 제안 받기(lib/advisor.ts)로 만든 요청서의 기록
  m.advisorAnswers = "상황 확인 답변";
  m.advisorNotes = "확인할 점";
  m.advisorPrereq = "일정상 선행";
  m.advisorAsk = "기관에 설명 요청";
  return m;
}
