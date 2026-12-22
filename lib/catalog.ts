/**
 * 역량 카탈로그 — 기관이 시험 항목별로 등록하는 "수행 조합"(동물종 × 투여경로 × 시험법)과
 * 조합마다의 표준 설계·리드타임·참고 단가.
 *
 * 항목(item)은 요청서 스키마(DETAILS)의 세부 항목에서 그대로 만들어져 요청서의 행과 1:1로 맞물린다.
 * 한 항목 아래 조합은 여러 개일 수 있다 (예: 단회투여독성 → 랫드·경구·TG 423 / 비글·정맥·용량증량법).
 */
import { CATS, DETAILS, type Cat, type Field, type Values } from "./rfq-schema";
import { isInVitroItem, type QuoteLineDef } from "./quote-items";
import { EFFICACY_CAT, costLines, modelsOf } from "./efficacy";
import { kdExtra, kindOfCategory, type KindDesign } from "./kind-design";

export type Glp = "GLP" | "Non-GLP" | "both";
export type CatalogOption = { name: string; amount: number | null };
export type CatalogRow = {
  /** DB id. 새 조합은 "new-…" 임시 id */
  id: string;
  item_key: string;
  category: string;
  item: string;
  available: boolean;
  glp: Glp;
  /** 가능한 동물종·계통. 첫 번째가 표준가 기준(대표) 동물종 */
  species: string[];
  /** 표준가 기준(대표) 투여 경로 = routes[0]. 이전 코드 호환용 */
  route: string | null;
  /** 0037: 가능한 투여 경로. 첫 번째가 표준가 기준 */
  routes: string[];
  /** 0037: 기준이 아닌 동물종·경로일 때 표준가. 동물종 금액은 기준 경로, 경로 금액은 기준 동물종일 때 */
  cond_prices?: CondPrice[];
  /** 조합 축 3: 시험법·가이드라인 */
  method: string | null;
  groups_ctrl: number | null;
  groups_test: number | null;
  per_sex: number | null;
  recovery_weeks: number | null;
  recovery_per_sex: number | null;
  dosing: string | null;
  weeks: number | null;
  includes: string[];
  options: CatalogOption[];
  unit: "total" | "per_sample";
  price_min: number | null;
  price_max: number | null;
  extra: Record<string, string | string[]>;
  note: string | null;
  last_amount: number | null;
  last_weeks: number | null;
  last_quoted_at: string | null;
  source: "manual" | "learned" | "empty";
  sort: number;
  /** 0029: 최근 제출한 최종보고서까지 주수 */
  report_weeks?: number | null;
  /** 0029: 최근 제출한 번역 주수 */
  translation_weeks?: number | null;
  /** 0029: 최근 제출한 앞 단계 (항목 키 또는 step::단계 이름) */
  after_keys?: string[];
  /** 0036: 표준가 (표준 설계 금액). 시험 목록에서 바꾸고, 저장할 때 price_min 에도 같은 값이 들어간다 */
  std_price?: number | null;
  /** 0055: 비GLP 표준가. 견적서 계산 규칙이 "별도 가격"일 때 비GLP 전환 금액을 정한다 (비우면 계산하지 않는다) */
  std_price_nonglp?: number | null;
  /** 2026-11-07: 갈래별 표준 설계 (효력·약동학·개별 분석). DB 에서는 extra.kd */
  kd?: KindDesign;
};

export type CondPrice = { species?: string; route?: string; price: number };

export type CatalogItem = { key: string; category: Cat; item: string };

export const itemKey = (category: string, item: string) => `${category}::${item}`;

/** 요청서 스키마에서 카탈로그 항목 목록을 만든다 ("기타"는 제외, 세부 항목이 없는 대분류는 대분류 자체가 항목) */
export function catalogItems(): CatalogItem[] {
  const out: CatalogItem[] = [];
  for (const cat of CATS) {
    const f = DETAILS[cat].find((x) => x.id === "items" || x.id === "segment");
    const names = (f?.options ?? []).filter((o) => o !== "기타");
    if (names.length === 0) names.push(cat);
    for (const item of names) out.push({ key: itemKey(cat, item), category: cat, item });
    // 요청서에는 "회복시험 2주" 조건으로 들어오고 시험 이름으로는 고르지 않는다. 기관 표준은 따로 등록한다 (lib/companions)
    if (cat === "일반독성") out.push({ key: itemKey(cat, "회복시험"), category: cat, item: "회복시험" });
  }
  return out;
}

/** 기본 포함 항목 후보 (총액 안에 든 것만 체크) */
export const INCLUDE_KEYS = ["임상병리", "조직병리(검경 포함)", "TK 분석", "조제물분석", "통계분석", "QA 점검", "영문 보고서", "시험물질 보관"] as const;

/** 별도 옵션으로 자주 빠지는 것 (옵션 추가 시 제안) */
export const OPTION_SUGGEST = ["특수염색", "TK 분석", "영문 보고서", "조직병리 판독(추가 장기)", "시험물질 보관", "면역조직화학", "전자현미경", "번역 보고서"];

export const SPECIES = ["SD 랫드", "Wistar 랫드", "F344 랫드", "ICR 마우스", "C57BL/6 마우스", "BALB/c 마우스", "CBA/J 마우스", "누드마우스", "rasH2 Tg 마우스", "기니피그", "NZW 토끼", "비글", "미니피그", "원숭이(영장류)", "송사리", "제브라피시", "in vitro(동물 없음)", "기타"];
export const ROUTES = ["경구(PO)", "정맥(IV)", "정맥 지속주입(Infusion)", "피하(SC)", "근육(IM)", "복강(IP)", "경피·피부", "점안", "흡입", "비강", "직장", "질", "뇌내", "관절강내", "이식", "해당 없음", "기타"];

/** 검체당 단가로 견적하는 대분류 */
export const PER_SAMPLE_CATS: readonly string[] = ["PK/TK/ADME·생체시료분석", "조제물분석"];

/* ── 시험법·가이드라인 후보 ───────────────────────────── */

export const SINGLE_DOSE_METHODS = ["OECD TG 420 고정용량법", "OECD TG 423 급성독성등급법", "OECD TG 425 상하법", "용량증량(DE)법", "최대투여량(Limit test)", "ICH M3 단회 설계(관찰 14일)", "MFDS 독성시험기준"];
export const REPEAT_DOSE_METHODS = ["OECD TG 407 (설치류 28일)", "OECD TG 408 (설치류 90일)", "OECD TG 409 (비설치류 90일)", "OECD TG 410 (경피 반복)", "OECD TG 412 (흡입 28일)", "OECD TG 413 (흡입 90일)", "OECD TG 452 (만성)", "ICH M3/S4 반복투여 설계", "MFDS 독성시험기준"];

const METHODS_BY_CAT: Partial<Record<Cat, string[]>> = {
  "발암성·종양원성": ["OECD TG 451 발암성", "OECD TG 453 만성·발암 복합", "ICH S1B rasH2", "MFDS 독성시험기준"],
  유전독성: ["OECD TG 기준", "ICH S2(R1)", "MFDS 독성시험기준"],
  생식발생독성: ["OECD TG 421/422 스크리닝", "OECD TG 414 배·태자발생", "OECD TG 415/416 세대", "OECD TG 443 (EOGRTS)", "ICH S5(R3)", "MFDS 독성시험기준"],
  "항원성·면역독성": ["OECD TG 406 GPMT/Buehler", "OECD TG 429 LLNA", "ICH S8 면역독성", "MFDS 독성시험기준"],
  국소독성: ["OECD TG 404 피부자극", "OECD TG 405 안자극", "MFDS 의약품 독성시험기준", "MFDS 화장품 안전성 평가 가이드라인"],
  국소내성: ["ICH M3 국소내성", "MFDS 독성시험기준", "자체 SOP"],
  안전성약리: ["ICH S7A", "ICH S7B", "자체 SOP"],
  동물대체시험: ["OECD TG 기준", "MFDS 화장품 동물대체시험법 가이드라인"],
  조제물분석: ["ICH Q2(R2)", "자체 SOP"],
  "PK/TK/ADME·생체시료분석": ["ICH M10 생체시료분석법 검증", "MFDS 생체시료분석법 밸리데이션 가이드라인", "자체 SOP"],
  "효력시험(약효)": ["자체 SOP"],
  환경유해성: ["OECD TG 기준", "화평법 시험방법", "농약 등록 시험기준"],
  "의료기기 생물학적 안전성": ["ISO 10993", "MFDS 의료기기 생물학적 안전성 평가 기준", "USP <87>/<88>"],
  "기타(임상병리·조직병리 등)": ["자체 SOP"],
};

/** 항목별 시험법 후보. 목록에 없으면 직접 입력 */
export function methodOptions(category: string, item: string): string[] {
  if (category === "일반독성") return /단회|급성/.test(item) ? SINGLE_DOSE_METHODS : REPEAT_DOSE_METHODS;
  // 효력시험은 시험법 자리에 질환 모델을 적는다. 후보는 공개 자료에서 확인된 예시
  if (category === EFFICACY_CAT) return modelsOf(item);
  return METHODS_BY_CAT[category as Cat] ?? [];
}

/**
 * 대분류별 추가 칸. 실무 관행 반영:
 * - 생체시료분석: GLP면 Full validation, 내부 확인용이면 검량선·QC 수준. Partial은 로트 변경 등 별도 상황
 * - 조직병리는 검경 포함이 기본, 특수염색은 별도
 */
export const EXTRA_FIELDS: Partial<Record<Cat, Field[]>> = {
  유전독성: [
    { id: "strains", type: "chips", label: "균주 (Ames)", options: ["TA98", "TA100", "TA1535", "TA1537", "TA102", "WP2 uvrA"] },
    { id: "cellLine", type: "select", label: "세포주 (in vitro)", options: ["CHL/IU", "CHO-K1", "TK6", "L5178Y", "인체 림프구", "기타"] },
    { id: "s9", type: "select", label: "S9 대사활성", options: ["±S9 모두", "-S9만", "+S9만"] },
    { id: "exposureProof", type: "radio", label: "노출증명 (in vivo)", options: ["기본 포함", "별도 옵션", "미수행"] },
    { id: "packageQuote", type: "radio", label: "3종 패키지 견적", options: ["가능", "항목별만"] },
  ],
  "PK/TK/ADME·생체시료분석": [
    { id: "matrix", type: "chips", label: "검체 종류", options: ["혈장", "혈청", "전혈", "뇨", "분변", "담즙", "조직", "뇌척수액"] },
    { id: "anticoag", type: "select", label: "항응고제", options: ["헤파린", "EDTA-K2", "EDTA-K3", "구연산나트륨", "없음"] },
    { id: "instrument", type: "select", label: "분석 장비", options: ["LC-MS/MS", "HPLC", "ELISA", "qPCR", "LSC(방사능)", "기타"] },
    { id: "validation", type: "select", label: "분석법 수준", options: ["Full validation (GLP)", "검량선·QC 수준 (비GLP·내부 확인용)", "의뢰자 분석법 이전"], help: "Partial validation은 로트 변경 등 별도 상황에서 추가로 견적해요." },
    { id: "methodDevFee", type: "text", label: "분석법 개발·검증 기본료 (원)", placeholder: "예: 15000000" },
  ],
  안전성약리: [
    { id: "telemetry", type: "select", label: "심혈관 Telemetry", options: ["보유(이식형)", "보유(재킷형)", "없음"] },
    { id: "hergCell", type: "text", label: "hERG 세포주·시스템", placeholder: "예: HEK293-hERG · 자동 패치클램프" },
    { id: "cnsMethod", type: "select", label: "중추신경계 평가법", options: ["Irwin", "FOB", "둘 다"] },
  ],
  조제물분석: [
    { id: "platform", type: "chips", label: "분석 플랫폼", options: ["HPLC", "LC-MS", "LC-MS/MS", "GC-MS", "ELISA", "기타"] },
    { id: "methodDev", type: "radio", label: "분석법 개발 포함", options: ["기본 포함", "별도 옵션", "의뢰자 제공만"] },
  ],
  생식발생독성: [
    { id: "mating", type: "text", label: "교배 방식", placeholder: "예: 1:1 동거, 최대 14일" },
    { id: "fetalExam", type: "chips", label: "태자 검사 범위", options: ["외표", "내장", "골격"] },
  ],
  동물대체시험: [{ id: "model", type: "text", label: "모델·키트", placeholder: "예: EpiDerm, KeraSkin, SkinEthic" }],
  "의료기기 생물학적 안전성": [{ id: "extract", type: "select", label: "표준 추출 조건", options: ["37℃ 72h", "50℃ 72h", "70℃ 24h", "121℃ 1h", "협의"] }],
  "효력시험(약효)": [
    { id: "induction", type: "text", label: "유발 방법", placeholder: "예: DSS 음수 투여 7일" },
    { id: "positiveControl", type: "text", label: "검증된 양성 대조약", placeholder: "이 모델에서 자료를 가진 대조약" },
    { id: "endpoints", type: "text", label: "기본 평가 지표", placeholder: "예: 체중, 질병활성지수, 대장 길이, 조직 점수" },
    { id: "customDev", type: "radio", label: "맞춤 모델 개발", options: ["가능", "불가"] },
  ],
  환경유해성: [{ id: "fish", type: "text", label: "어종", placeholder: "예: 송사리(Oryzias latipes)" }],
};

/**
 * 기관 설명 칸 — 가이드라인이 정하지 않아 기관마다 다른 부분 (기술문서의 [기관 재량]).
 * 단추는 값을 정하지 않는다. 기관이 적은 내용을 비교표에 나란히 보여 준다.
 * id는 exp_ 로 시작하고, 카탈로그와 회신의 design.extra 에 저장된다.
 */
const EXPLAIN: Partial<Record<Cat, [string, string, string][]>> = {
  일반독성: [
    ["exp_recovery", "회복 동물 지정 방식", "예: 대조군·고용량군의 마지막 5마리/성을 회복 동물로 지정"],
    ["exp_tk", "독성동태 채혈 방식·시점·검체 수", "예: 위성군 3마리/성/군, 투여 1일·종료일 각 6시점, 총 288검체"],
    ["exp_histo", "조직병리 범위", "예: 대조군·고용량군 전 장기 판독, 표적 장기는 전 군. 특수염색 별도"],
    ["exp_drf", "용량결정시험 구성·포함 여부", "예: 2주 DRF 3마리/성/군, 본시험 견적에 미포함"],
    ["exp_site", "투여 부위 조직병리 (주사제)", "예: 투여 부위 1곳 채취, 견적 포함"],
    ["exp_inhal", "흡입 노출 방식·입자 크기·기관지폐포세척", "예: 비부 노출, MMAD 1~3 µm 목표, BAL 포함"],
  ],
  유전독성: [["exp_prelim", "용량 설정 예비시험·확인 시험", "예: 용량 설정 시험 포함, 확인 시험은 별도"]],
  생식발생독성: [
    ["exp_animals", "임신동물 확보·교배 시작 동물 수", "예: 자체 교배, 군당 22마리 교배 시작"],
    ["exp_tk", "독성동태 채혈 방식·검체 수", "예: 위성군 3마리/군, 임신 6일·17일"],
    ["exp_fetal", "태자 검사 범위·골격 염색", "예: 한 배의 절반 내장, 절반 골격(알리자린 레드 단일 염색)"],
    ["exp_behav", "행동·기능 검사 (출생 전후 시험)", "예: 수중미로, 운동량, 청각 놀람 반응"],
  ],
  "발암성·종양원성": [
    ["exp_strain", "계통과 배경자료 보유 기간", "예: SD 랫드, 최근 5년 배경자료 보유"],
    ["exp_tg", "형질전환 마우스 시험 설계", "예: 기간, 군당 동물 수, 양성대조군"],
    ["exp_tk", "독성동태 위성군·채혈 시점", ""],
    ["exp_path", "병리 판독 범위·피어리뷰", "예: 전 군 전 장기 판독, 피어리뷰 포함"],
  ],
  "항원성·면역독성": [
    ["exp_groups", "군 구성 (용량·보조제·결합체)", "예: 저·고용량 × 보조제 유무, 단백 결합체 군 포함, 군당 5마리"],
    ["exp_tdar", "면역기능시험 설계 (항원·일정·측정법)", "예: KLH, 투여 15일 면역, ELISA로 IgM·IgG"],
    ["exp_pos", "양성대조 실시 방식", "예: 시험마다 동시 실시"],
  ],
  국소독성: [["exp_n", "동물 수와 판정 기준", "예: 토끼 3마리, 1차 자극 지수로 판정"]],
  국소내성: [["exp_design", "동물종·동물 수·투여 기간", "예: 토끼 3마리/군, 단회 정맥 주위 투여"]],
  안전성약리: [
    ["exp_tele", "텔레메트리 동물 수와 설계", "예: 비글 4마리 교차 설계, 노출 확인 포함"],
    ["exp_herg", "hERG 농도 수·농도 검증", "예: 4농도, 조제액 농도 검증 포함"],
  ],
  "PK/TK/ADME·생체시료분석": [
    ["exp_val", "분석법 검증 횟수와 구분", "예: 랫드 혈장 전체 검증 1회, 개 혈장 부분 검증 1회"],
    ["exp_samples", "채혈 시점과 예상 검체 수", "예: 8시점 × 3마리 × 3용량 = 72검체"],
  ],
  "효력시험(약효)": [
    ["exp_groups", "군 구성 (군 이름·처치·마릿수)", "예: 정상 8, 유발 대조 8, 양성 대조 8, 시험물질 저·중·고 각 8"],
    ["exp_schedule", "유발·투여·관찰 일정", "예: 유발 7일, 투여 14일(1일 1회 경구), 15일째 종료"],
    ["exp_endpoints", "포함한 평가 지표", "총액에 든 지표"],
    ["exp_options", "선택 평가 지표와 금액", "예: 사이토카인 5종 +3,000,000원"],
    ["exp_posdata", "양성 대조약과 자료 보유", "예: 설파살라진, 이 모델에서 자료 보유"],
    ["exp_assume", "가정과 제외 사항", "예: 시험물질 조제는 의뢰자 제공 용액 기준, 예비시험 미포함"],
  ],
  조제물분석: [
    ["exp_val", "분석법 검증 횟수와 구분", "예: 체외 유전독성 1회, 체외 약리 1회, 체내 1회"],
    ["exp_crit", "허용 기준과 분석 횟수", "예: 함량 ±10%, 투여 1주·종료 주 분석"],
  ],
};
export const EXPLAIN_FIELDS: Partial<Record<Cat, Field[]>> = {};
for (const [cat, list] of Object.entries(EXPLAIN) as [Cat, [string, string, string][]][]) {
  EXPLAIN_FIELDS[cat] = list.map(([id, label, placeholder]) => ({ id, type: "text", label, placeholder }));
  EXTRA_FIELDS[cat] = [...(EXTRA_FIELDS[cat] ?? []), ...EXPLAIN_FIELDS[cat]!];
}
// 회신에만 있는 기관 설명 (2026-11-07): 견적서의 "디자인을 고친 이유"·"의뢰자에게 확인할 것"이 들어온다. 시험 목록에는 두지 않는다
for (const cat of ["효력시험(약효)", "PK/TK/ADME·생체시료분석", "기타(임상병리·조직병리 등)", "조제물분석"] as Cat[]) {
  EXPLAIN_FIELDS[cat] = [
    ...(EXPLAIN_FIELDS[cat] ?? []),
    { id: "exp_why", type: "text", label: "요청과 다르게 설계한 이유", placeholder: "예: 용량 반응을 보려고 시험물질군을 두 용량으로 했습니다" },
    { id: "exp_asks", type: "text", label: "의뢰자에게 확인할 것", placeholder: "예: 투여 시작을 유발과 같은 날로 해도 되는지" },
  ];
}
/** design.extra 에서 기관 설명만 뽑아 [라벨, 값] 으로 */
export function explainOf(category: string, extra: unknown): [string, string][] {
  if (!extra || typeof extra !== "object") return [];
  const e = extra as Record<string, unknown>;
  const costs = category === EFFICACY_CAT ? costLines(e) : [];
  return [...(EXPLAIN_FIELDS[category as Cat] ?? []).flatMap((f) => (typeof e[f.id] === "string" && (e[f.id] as string).trim() ? [[f.label ?? f.id, e[f.id] as string] as [string, string]] : [])), ...costs];
}

/** 견적 항목에 저장된 설계(jsonb) → 한 줄 요약. 비교표와 견적 상세가 같은 요약을 쓴다 */
export function designOfStored(d: Record<string, unknown> | null | undefined): string | undefined {
  if (!d || typeof d !== "object") return undefined;
  const n = (k: string) => (typeof d[k] === "number" ? (d[k] as number) : null);
  const s = designSummary({
    species: Array.isArray(d.species) ? (d.species as string[]) : [],
    groups_ctrl: n("groups_ctrl"), groups_test: n("groups_test"), per_sex: n("per_sex"),
    recovery_weeks: n("recovery_weeks"), recovery_per_sex: n("recovery_per_sex"),
    route: typeof d.route === "string" ? d.route : null, dosing: typeof d.dosing === "string" ? d.dosing : null,
    method: typeof d.method === "string" ? d.method : null,
  });
  return s || undefined;
}

let seq = 0;
/** 새 조합 (저장 전). 축 값은 프리셋이나 복제 원본에서 받을 수 있다 */
export function newVariant(it: CatalogItem, init: Partial<CatalogRow> = {}): CatalogRow {
  seq++;
  return {
    id: `new-${Date.now()}-${seq}`,
    item_key: it.key, category: it.category, item: it.item,
    available: true, glp: "both", species: [], route: null, routes: [], method: null,
    groups_ctrl: null, groups_test: null, per_sex: null, recovery_weeks: null, recovery_per_sex: null, dosing: null, weeks: null,
    includes: [], options: [], unit: PER_SAMPLE_CATS.includes(it.category) ? "per_sample" : "total",
    price_min: null, price_max: null, extra: {}, note: null,
    last_amount: null, last_weeks: null, last_quoted_at: null, source: "empty", sort: 0,
    ...init,
  };
}

export const isNewId = (id: string) => !/^[0-9a-f-]{36}$/.test(id);

/** 조합 이름: 동물종 · 경로 · 시험법 */
export function variantLabel(r: Pick<CatalogRow, "species" | "route" | "method">): string {
  return [r.species.length ? r.species.join("·") : "동물종 미지정", r.route || "경로 미지정", r.method || "시험법 미지정"].join(" · ");
}

/** 설계 한 줄 요약 (회신 표·비교표 표시용) */
export function designSummary(r: Pick<CatalogRow, "species" | "groups_ctrl" | "groups_test" | "per_sex" | "recovery_weeks" | "recovery_per_sex" | "route" | "dosing"> & { method?: string | null }): string {
  const p: string[] = [];
  if (r.species?.length) p.push(r.species.join("·"));
  if (r.route) p.push(r.route);
  if (r.method) p.push(r.method);
  if (r.groups_ctrl != null || r.groups_test != null) p.push(`대조 ${r.groups_ctrl ?? 0} + 시험 ${r.groups_test ?? 0}군`);
  if (r.per_sex != null) p.push(`암수 각 ${r.per_sex}`);
  if (r.recovery_weeks) p.push(`회복 ${r.recovery_weeks}주${r.recovery_per_sex ? ` (+${r.recovery_per_sex}/성)` : ""}`);
  if (r.dosing) p.push(r.dosing);
  return p.join(" · ");
}

/* ── 초안 채우기 ─────────────────────────────────────────── */

export type Prefill = {
  avail: "" | "가능" | "조건부 가능" | "불가";
  amount: string;
  weeks: string;
  reason: string;
  source: "catalog" | "learned" | "manual";
  /** 요청 조건이 표준 설계와 다른 칸 이름들. 비어 있으면 그대로 써도 됨 */
  checks: string[];
  design: Record<string, unknown>;
  unit: "total" | "per_sample";
  unitPrice: string;
  /** 0029: 지난 회신의 최종보고서까지·번역 주수 */
  reportWeeks: string;
  translationWeeks: string;
};

function condOf(payload: Values, cat: string, id: string): string | string[] | undefined {
  const v = payload[`${cat}.${id}`];
  return typeof v === "boolean" ? undefined : v;
}
const asList = (v: string | string[] | undefined): string[] => (Array.isArray(v) ? v : typeof v === "string" && v ? [v] : []);

/** 요청서의 종("랫드")과 카탈로그의 계통("SD 랫드")을 같은 것으로 본다 */
function speciesMatch(req: string[], cat: string[]): boolean | null {
  if (!req.length || !cat.length) return null;
  return req.some((s) => cat.some((cs) => cs.includes(s.replace(/\(.*\)/, "").trim()) || s.includes(cs)));
}
/** "OECD TG 423 급성독성등급법" vs 요청 "TG 423" 처럼 번호·핵심어가 겹치면 같은 시험법 */
function methodMatch(req: string[], m: string | null): boolean | null {
  if (!req.length || !m) return null;
  const norm = (s: string) => s.toLowerCase().replace(/\s+/g, "");
  const key = (s: string) => (s.match(/tg\s*\d+|\d{3,}|[a-z]+\d[a-z]?/i)?.[0] ?? s).toLowerCase().replace(/\s+/g, "");
  return req.some((r) => norm(m).includes(norm(r)) || norm(r).includes(norm(m)) || key(r) === key(m));
}

/** "DSS 유도 대장염" vs "대장염(DSS)" 처럼 두 글자 이상 낱말이 하나라도 겹치면 같은 모델 */
function modelMatch(req: string[], m: string | null): boolean | null {
  if (!req.length || !m) return null;
  const words = (x: string) => new Set(x.toLowerCase().split(/[^0-9a-z가-힣]+/).filter((w) => w.length >= 2 && !["유도", "모델", "마우스", "랫드"].includes(w)));
  const mine = words(m);
  return req.some((r) => [...words(r)].some((w) => mine.has(w)));
}

/** 표준가가 대표(첫 번째) 동물종·경로 기준이라, 다른 동물종·경로로 맞으면 금액을 기관이 확인한다 */
export const PRICE_CHECK_SPECIES = "동물종별 금액 확인";
export const PRICE_CHECK_ROUTE = "투여경로별 금액 확인";
const NO_ROUTE = "해당 없음";

/**
 * 요청 조건과 가장 가까운 시험을 고른다. 없으면 undefined.
 * 시험 하나에 가능한 동물종·경로가 여럿이면, 돌려주는 row 는 요청에 맞는 동물종·경로 하나로 좁힌 사본이다.
 */
export function pickVariant(variants: CatalogRow[], row: QuoteLineDef, payload: Values): { row: CatalogRow; mismatch: string[] } | undefined {
  if (!variants.length) return undefined;
  const c = row.category;
  const noRoute = isInVitroItem(row.name);
  // 동물종은 분야 단위로 고르므로, 같은 분야 in vivo 시험에서 고른 종을 in vitro 시험에 대 보지 않는다
  const reqSpecies = noRoute ? [] : asList(condOf(payload, c, "species"));
  const reqRoute = typeof payload.route === "string" ? payload.route : "";
  const reqMethod = asList(condOf(payload, c, "method"));
  const reqGlp = condOf(payload, c, "glpLevel");
  let best: { row: CatalogRow; score: number; mismatch: string[] } | undefined;
  for (const v of variants) {
    let score = v.available ? 0 : -100;
    const mismatch: string[] = [];
    // 동물을 쓰지 않는 시험(Ames 등)이나 경로를 "해당 없음"으로 적은 시험은 요청서의 투여경로와 맞춰 보지 않는다
    const routes = noRoute ? [] : (v.routes?.length ? v.routes : v.route ? [v.route] : []).filter((x) => x !== NO_ROUTE);
    let species = v.species.slice(0, 1);
    let route = routes[0] ?? v.route ?? null;
    const sm = speciesMatch(reqSpecies, v.species);
    if (sm === true) {
      score += 4;
      const hit = v.species.filter((cs) => speciesMatch(reqSpecies, [cs]));
      species = hit;
      if (!hit.includes(v.species[0])) mismatch.push(PRICE_CHECK_SPECIES);
    } else if (sm === false) mismatch.push("동물종");
    if (reqRoute && routes.length) {
      if (routes.includes(reqRoute)) {
        score += 2;
        route = reqRoute;
        if (reqRoute !== routes[0]) mismatch.push(PRICE_CHECK_ROUTE);
      } else mismatch.push("투여경로");
    }
    // 효력시험은 시험법 자리에 질환 모델이 있다. 이름 표기가 기관마다 달라 핵심어가 겹치면 같은 모델로 본다
    const eff = c === EFFICACY_CAT;
    const mm = eff ? modelMatch(reqMethod, v.method) : methodMatch(reqMethod, v.method);
    if (mm === true) score += 2; else if (mm === false) mismatch.push(eff ? "질환 모델" : "시험법");
    if (typeof reqGlp === "string" && (reqGlp === "GLP" || reqGlp === "Non-GLP") && v.glp !== "both") { if (v.glp === reqGlp) score += 1; else mismatch.push(`${reqGlp} 수행`); }
    if (v.source === "manual") score += 0.5;
    // 기준이 아닌 동물종·경로면 그 조건 금액을 쓴다. 둘 다 기준이 아니거나 금액이 없으면 기관이 확인한다
    let picked: CatalogRow = { ...v, species, route };
    const offSp = mismatch.includes(PRICE_CHECK_SPECIES), offRt = mismatch.includes(PRICE_CHECK_ROUTE);
    if (offSp !== offRt) {
      const cp = (v.cond_prices ?? []).find((x) => (offSp ? x.species === species[0] : x.route === route));
      if (cp) {
        picked = { ...picked, std_price: cp.price, price_min: cp.price, price_max: null };
        mismatch.splice(mismatch.indexOf(offSp ? PRICE_CHECK_SPECIES : PRICE_CHECK_ROUTE), 1);
      }
    }
    if (!best || score > best.score) best = { row: picked, score, mismatch };
  }
  return best && { row: best.row, mismatch: best.mismatch };
}

/** 요청서의 행 + 고른 조합 → 초안 한 행 */
export function prefillRow(row: QuoteLineDef, picked: { row: CatalogRow; mismatch: string[] } | undefined, payload: Values): Prefill {
  const base: Prefill = { avail: "", amount: "", weeks: "", reason: "", source: "manual", checks: [], design: {}, unit: "total", unitPrice: "", reportWeeks: "", translationWeeks: "" };
  if (!picked) return base;
  const cat = picked.row;
  const design = {
    species: cat.species, route: cat.route, method: cat.method,
    groups_ctrl: cat.groups_ctrl, groups_test: cat.groups_test, per_sex: cat.per_sex,
    recovery_weeks: cat.recovery_weeks, recovery_per_sex: cat.recovery_per_sex, dosing: cat.dosing,
    // 효력·약동학 기관 표준 설계가 있으면 비용 다섯 칸·설계 설명도 초안에 넣는다 (견적서 없이 바로 회신할 때)
    extra: cat.kd ? { ...cat.extra, ...kdExtra(kindOfCategory(cat.category), cat.kd) } : cat.extra,
  };
  if (!cat.available) return { ...base, avail: "불가", reason: "해당 조합은 수행하지 않아요.", source: "catalog", design };

  const checks: string[] = [...picked.mismatch];
  const c = row.category;
  const reqRecovery = condOf(payload, c, "recovery");
  if (typeof reqRecovery === "string" && reqRecovery && !["없음", "미정"].includes(reqRecovery)) {
    const w = parseInt(reqRecovery, 10);
    if (!cat.recovery_weeks || (Number.isFinite(w) && w !== cat.recovery_weeks)) checks.push(`회복군 ${reqRecovery}`);
  }
  const incl = (k: string) => cat.includes.some((x) => x.startsWith(k)) || cat.options.some((o) => o.name.startsWith(k));
  if (condOf(payload, c, "tk") === "포함" && !incl("TK")) checks.push("TK 병행");
  if (condOf(payload, c, "formulation") === "포함" && !incl("조제물분석")) checks.push("조제물분석");
  if (condOf(payload, c, "histopath") === "포함" && !incl("조직병리")) checks.push("조직병리");
  if (condOf(payload, c, "doseRange") === "포함") checks.push("용량설정시험");
  if (condOf(payload, c, "exposure") === "포함" && !incl("노출증명") && cat.extra?.exposureProof !== "기본 포함") checks.push("노출증명");
  // 참고 단가가 범위(최저~최고)로 적혀 있으면 하한을 그대로 금액으로 쓰지 않는다. 기관이 보고 정한다
  if (cat.price_min != null && cat.price_max != null && cat.price_max !== cat.price_min) checks.push("단가 범위 확인");

  const source: Prefill["source"] = cat.source === "manual" || cat.price_min != null || cat.weeks != null ? "catalog" : cat.last_amount != null ? "learned" : "manual";
  const amount = checks.length ? "" : cat.unit === "per_sample" ? "" : String(cat.price_min ?? cat.last_amount ?? "");
  const weeks = String(cat.weeks ?? cat.last_weeks ?? "");
  return {
    avail: "가능", amount, weeks, reason: "", source, checks: [...new Set(checks)], design,
    unit: cat.unit, unitPrice: cat.unit === "per_sample" ? String(cat.price_min ?? cat.last_amount ?? "") : "",
    reportWeeks: cat.report_weeks ? String(cat.report_weeks) : "",
    translationWeeks: cat.translation_weeks ? String(cat.translation_weeks) : "",
  };
}

/** 요청서의 행 → 카탈로그 항목 키 (행 이름이 세부 항목명 또는 대분류명) */
export function rowKey(row: QuoteLineDef): string {
  return itemKey(row.category, row.name === row.category ? row.category : row.name);
}

/** 대분류 목록 (표시 순서 = 스키마 순서) */
export const CATEGORY_ORDER: readonly string[] = CATS;
