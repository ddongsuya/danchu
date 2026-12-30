/**
 * 네 갈래 가상 요청 (시험바이오 SB-101). 로컬 시험 서버 전용 값이고 실제 회사·기관·단가가 아니다.
 * 요청서 칸 이름은 lib/rfq-schema.ts 의 DETAILS 를 따른다.
 */
export type Kind = "tox" | "pd" | "pk" | "other";

export const KIND_LABEL: Record<Kind, string> = { tox: "독성", pd: "효력", pk: "PK", other: "개별 분석" };

const base = {
  company: "시험바이오", name: "정의뢰", dept: "개발팀", email: "req@test.local", phone: "010-1234-5678", orgType: "바이오벤처",
  purpose: "허가자료 제출용", intent: "발주 예정", devField: "합성의약품", authority: ["식약처(MFDS)"], substance: "SB-101", start: "1~3개월",
  confid: "일반", budget: "미정·비공개", croCount: "전체", agreePrivacy: true, agreeTerms: true, agreeShare: true,
};

/** 기관 화면에 선정 전에는 보이면 안 되는 의뢰자 정보 */
export const REQUESTER_PRIVATE = [base.company, base.name, base.phone];

export const REQUESTS: Record<Kind, Record<string, unknown>> = {
  tox: {
    ...base, categories: ["일반독성", "유전독성"], notes: "1상 IND 제출용이에요. 4주 반복투여 회복군은 대조군과 고용량군에 둬 주세요.",
    "일반독성.items": ["반복투여 4주"], "일반독성.species": ["랫드"], "일반독성.recovery": "2주", "일반독성.tk": "포함",
    "일반독성.formulation": "포함", "일반독성.histopath": "포함", "일반독성.glpLevel": "GLP",
    "유전독성.items": ["복귀돌연변이(Ames, TG 471)", "염색체이상 in vitro(TG 473)", "소핵 in vivo(랫드)"], "유전독성.species": ["랫드"], "유전독성.glpLevel": "GLP",
  },
  pd: {
    ...base, categories: ["효력시험(약효)"], notes: "대장염 모델에서 용량을 고르려고요.",
    "효력시험(약효).items": ["소화기"], "효력시험(약효).method": "DSS 유도 대장염", "효력시험(약효).species": ["마우스"],
    "효력시험(약효).groups": "5군, 군당 8마리", "효력시험(약효).duration": "2주, 1일 1회", "효력시험(약효).positive": "필요", "효력시험(약효).pilot": "불필요",
    "효력시험(약효).endpoints": "체중, 질병활성지수, 대장 길이, 조직 점수, 사이토카인", "효력시험(약효).glpLevel": "Non-GLP",
  },
  pk: {
    ...base, categories: ["PK/TK/ADME·생체시료분석"], notes: "용량을 정하기 전에 노출을 확인하려고요.",
    "PK/TK/ADME·생체시료분석.items": ["PK(약물동태)", "분석법 검증(Partial)"], "PK/TK/ADME·생체시료분석.species": ["랫드"], "PK/TK/ADME·생체시료분석.design": ["단회"],
    "PK/TK/ADME·생체시료분석.groupCount": "2 (IV 1군, PO 1군)", "PK/TK/ADME·생체시료분석.perGroup": "3", "PK/TK/ADME·생체시료분석.matrix": ["혈장"],
    "PK/TK/ADME·생체시료분석.anticoag": "EDTA-K2", "PK/TK/ADME·생체시료분석.instrument": "LC-MS/MS",
    "PK/TK/ADME·생체시료분석.sampling": "0.083, 0.25, 0.5, 1, 2, 4, 8, 24h · 총 8회", "PK/TK/ADME·생체시료분석.glpLevel": "Non-GLP",
  },
  other: {
    ...base, categories: ["기타(임상병리·조직병리 등)"], notes: "4주 시험에서 남은 시료예요.",
    "기타(임상병리·조직병리 등).items": ["임상병리", "조직병리", "단백질·면역 분석", "유전자·분자 분석"],
    "기타(임상병리·조직병리 등).samples": "랫드 혈청, 40개",
    "기타(임상병리·조직병리 등).desc": "생화학 전체와 혈액학, 간과 신장 H&E 판독, TNF-α와 IL-6 ELISA, 염증 유전자 qPCR 3개를 받고 싶어요.",
  },
};

/** 2차 상세 견적에서 의뢰자가 바꾸는 조건 한 칸 [요청서 칸, 바꾼 값] */
export const DETAIL_CHANGE: Record<Kind, [string, string]> = {
  tox: ["일반독성.doses", "28회"],
  pd: ["효력시험(약효).groups", "5군, 군당 10마리"],
  pk: ["PK/TK/ADME·생체시료분석.sampling", "0.083, 0.25, 0.5, 1, 2, 4, 8, 12, 24h · 총 9회"],
  other: ["기타(임상병리·조직병리 등).samples", "랫드 혈청, 60개"],
};

/** 기관 두 곳의 가상 회신 [시험 행별 금액(원), 전체 기간(주)]. 행 수가 더 많으면 마지막 값을 되풀이한다 */
export const REPLIES: Record<Kind, [number[], number][]> = {
  tox: [[[43_400_000, 6_600_000, 11_500_000, 15_200_000], 15], [[53_700_000, 8_500_000, 13_800_000, 17_500_000], 18]],
  pd: [[[26_500_000], 8], [[29_800_000], 9]],
  pk: [[[9_600_000, 4_800_000], 5], [[10_400_000, 5_200_000], 6]],
  other: [[[3_200_000, 4_600_000, 2_900_000, 1_700_000], 4], [[3_500_000, 4_200_000, 3_100_000, 1_900_000], 5]],
};

export const QUESTIONS: Record<Kind, { cro: string; croAnswer: string; sponsor: string; sponsorAnswer: string }> = {
  tox: { cro: "회복군은 대조군과 고용량군에 군당 5마리씩 두면 될까요?", croAnswer: "네, 군당 암수 5마리씩이에요.", sponsor: "최종 보고서 초안은 부검 뒤 몇 주에 받을 수 있나요?", sponsorAnswer: "부검 뒤 8주에 드려요." },
  pd: { cro: "양성 대조 물질은 메살라진으로 정해도 될까요?", croAnswer: "네, 메살라진으로 해 주세요.", sponsor: "조직 점수는 판독자 두 명이 눈가림으로 매기나요?", sponsorAnswer: "네, 두 명이 눈가림으로 매겨요." },
  pk: { cro: "IV 투여 용량과 투여액 농도를 알려 주세요.", croAnswer: "1 mg/kg, 0.5 mg/mL예요.", sponsor: "분석법 검증에 안정성 항목이 들어가나요?", sponsorAnswer: "동결융해와 단기 안정성이 들어가요." },
  other: { cro: "혈청 시료는 냉동 상태로 받나요? 시료당 양도 알려 주세요.", croAnswer: "냉동(-70도)이고 시료당 300 µL예요.", sponsor: "qPCR 프라이머는 기관에서 설계하나요?", sponsorAnswer: "네, 저희가 설계하고 검증해요." },
};
