/**
 * 개별 분석 단가 (0061 cro_std_sheets kind=analysis, 2026-12-06 시안 "분석별 세부 설정").
 * 분석 15개마다 항목 단가, 계산 기준, 고정비, QC, 보고서를 기관이 정하고, 견적서는 고른 항목 × 수량으로 계산한다.
 * 항목 이름과 계산 기준은 고르기 쉽게 넣어 둔 것이고 금액은 기관이 넣은 값만 쓴다. 순수 함수만 둔다.
 */
type Spec = {
  /** [영역, 항목들] */
  areas: [string, string[]][];
  /** 단가 칸 이름 */
  unit: string;
  /** 영역마다 패널 단가를 함께 받는다 */
  panel?: boolean;
  basis: [string, string[]][];
  fixed: string[];
  qc: boolean;
  /** 검체 수 칸과 두 번째 수량 칸 이름 */
  n: string; m?: string;
  /** validation 이 있는 분석: f 조제물, b 생체시료 */
  val?: "f" | "b";
  histo?: boolean;
};

const REPEAT: [string, string[]] = ["반복 측정", ["1회", "중복(2회)", "삼중(3회)"]];
const RECV = "시료 접수·보관";
export const ANALYSES: Record<string, Spec> = {
  "조제물분석·validation": { val: "f", areas: [], unit: "시점·검체당", basis: [], fixed: ["분석법 개발"], qc: true, n: "검체 수" },
  임상병리: {
    areas: [
      ["혈액학적검사", ["RBC", "HGB", "HCT", "MCV", "MCH", "MCHC", "RDW", "PLT", "WBC", "백혈구 감별(NEU·LYM·MONO·EOS·BASO)", "RET"]],
      ["응고검사", ["PT", "APTT", "FIB"]],
      ["생화학적검사", ["ALT", "AST", "ALP", "GGT", "T-BIL", "TP", "ALB", "A/G", "GLU", "BUN", "CREA", "T-CHO", "TG", "Ca", "IP", "Na", "K", "Cl", "CK", "LDH"]],
      ["요검사", ["요량", "색·혼탁", "pH", "비중", "단백", "포도당", "케톤", "빌리루빈", "잠혈", "유로빌리노겐", "아질산", "백혈구"]],
      ["요침사", ["적혈구", "백혈구", "상피세포", "원주", "결정"]],
    ],
    unit: "항목 × 샘플", panel: true, basis: [], fixed: [RECV], qc: true, n: "검체 수",
  },
  조직병리: { histo: true, areas: [], unit: "", basis: [], fixed: [], qc: false, n: "마리 수" },
  "단백질·면역 분석": {
    areas: [["방법", ["ELISA", "Multiplex", "Western blot", "ADA(항약물항체)", "NAb(중화항체)"]], ["측정 항목", ["IL-6", "TNF-α", "IL-1β", "IFN-γ", "IgG", "IgE"]]],
    unit: "항목 × 샘플", panel: true, basis: [["계산 기준", ["샘플당", "플레이트(런)당"]], ["키트", ["단가에 포함", "의뢰자 제공", "실비 별도"]], REPEAT],
    fixed: ["분석법 셋업", "분석법 검증", RECV], qc: true, n: "검체 수",
  },
  "유전자·분자 분석": {
    areas: [["추출", ["RNA 추출", "DNA 추출"]], ["측정", ["qPCR", "벡터 copy 정량(qPCR)", "벡터 copy 정량(ddPCR)", "RNA-seq"]]],
    unit: "항목 × 샘플", basis: [["qPCR 계산", ["유전자 × 샘플", "샘플당(유전자 묶음)"]], REPEAT], fixed: ["프라이머 설계·검증", "분석법 검증", RECV], qc: true, n: "검체 수", m: "유전자 수",
  },
  "세포 분석": {
    areas: [["유세포 분석", ["기본 패널", "마커 추가 1개", "면역표현형(T·B·NK)"]], ["세포 기반", ["세포 생존", "세포 독성", "증식"]]],
    unit: "항목 × 샘플", panel: true, basis: [], fixed: ["패널 셋업·검증", "시료 접수"], qc: true, n: "검체 수",
  },
  "약물·대사체 정량": { val: "b", areas: [], unit: "샘플당", basis: [], fixed: ["분석법 개발", RECV], qc: true, n: "검체 수" },
  "영상 촬영·영상 분석": {
    areas: [["장비", ["IVIS", "micro-CT", "MRI", "초음파"]], ["분석", ["영상 정량 분석", "3D 재구성"]]],
    unit: "마리 × 회차", basis: [["계산 기준", ["마리 × 촬영 회차", "촬영 1회 고정"]], ["조영제·발광 기질", ["단가에 포함", "실비 별도"]]], fixed: ["장비 셋업"], qc: false, n: "마리 수", m: "촬영 회차",
  },
  "생리·기능·행동 측정": {
    areas: [["행동", ["FOB·Irwin", "운동량", "로타로드", "수중미로", "Y-미로", "통증(von Frey)", "통증(hot plate)"]], ["생리", ["텔레메트리 심전도·혈압", "호흡(WBP)", "체온"]]],
    unit: "마리 × 시점", basis: [["계산 기준", ["마리 × 시점", "마리당 일괄"]]], fixed: ["텔레메트리 이식 수술", "장비 셋업·순화"], qc: false, n: "마리 수", m: "시점 수",
  },
  "미생물·오염 검사": { areas: [["항목", ["무균", "엔도톡신(LAL)", "마이코플라스마", "바이오버든", "미생물 한도"]]], unit: "검체 × 항목", basis: [], fixed: ["방법 적합성 시험"], qc: true, n: "검체 수" },
  "조직교차반응성(인체 조직)": { areas: [["인체 조직 패널", ["권고 조직 목록 전체", "조직 추가 1종", "공여자 추가 1명"]]], unit: "1식 · 추가 단위", basis: [["판독", ["단가에 포함", "별도"]]], fixed: ["염색 조건 확립", "인체 조직 구매"], qc: false, n: "" },
  인체첩포시험: { areas: [["구성", ["피험자 1명", "시험 물질 1개 추가", "판독 시점 1회 추가"]]], unit: "단위마다", basis: [["피험자 사례비", ["단가에 포함", "별도"]]], fixed: ["IRB 심의", "피험자 모집"], qc: false, n: "피험자 수" },
  "병리 피어리뷰": { areas: [["대상", ["슬라이드", "장기", "동물"]]], unit: "대상 1개당", basis: [], fixed: [], qc: false, n: "대상 수" },
  다지점시험: { areas: [["항목", ["지점 관리", "지점 QA 점검", "지점 방문"]]], unit: "항목마다", basis: [["계산 기준", ["지점당", "1식"]]], fixed: ["주 시험자 조정"], qc: false, n: "지점 수" },
  "위탁 보관": { areas: [["보관 조건", ["상온", "냉장(2~8℃)", "-20℃", "-80℃", "액체질소"]]], unit: "개 × 월", basis: [["계산 기준", ["박스 × 월", "검체 × 월"]]], fixed: ["입고 등록", "반출 1회"], qc: false, n: "보관 수", m: "개월" },
};
export const ANALYSIS_KEYS = Object.keys(ANALYSES);
export const REPORTS = ["정식 보고서", "raw data"];
export const QC_CYCLES = ["하루 1회", "런(측정)마다", "견적 1건에 1회"];

export const VAL_ITEMS: Record<"f" | "b", string[]> = {
  f: ["특이성", "검량선(직선성)", "범위", "정확성", "정밀성(반복성)", "정밀성(중간정밀성)", "정량한계", "검출한계", "완건성", "용액 안정성", "조제물 안정성", "균질성"],
  b: ["선택성", "특이성", "매트릭스 효과", "검량선", "정확성·정밀성", "정량하한", "희석 적합성", "캐리오버", "안정성(동결·해동)", "안정성(단기·장기)", "처리 후 안정성", "재주입 재현성"],
};
const VAL_PRE: Record<"f" | "b", string[]> = { f: ["특이성", "검량선(직선성)", "정확성", "정밀성(반복성)"], b: ["선택성", "검량선", "정확성·정밀성", "정량하한"] };
/** 시험 중 조제물분석 / 샘플 분석: [이름, 단위] */
export const VAL_RUNS: Record<"f" | "b", [string, string][]> = {
  f: [["함량", "시점·검체당"], ["균질성", "시점·검체당"], ["안정성", "시점·검체당"]],
  b: [["샘플 분석", "샘플당"], ["ISR 재분석", "샘플당"], ["대사체 확인", "1식"], ["PK 파라미터 계산", "1식"]],
};

export const HISTO_ANIMALS = ["SD 랫드", "Wistar(Han) 랫드", "C57BL/6 마우스", "ICR(CD-1) 마우스", "비글", "시노몰구스 원숭이", "NZW 토끼"];
const ORGANS = ["뇌", "뇌하수체", "척수", "좌골신경", "눈·시신경", "하더샘", "갑상선·부갑상선", "부신", "흉선", "비장", "림프절(하악)", "림프절(장간막)", "골수", "대퇴골", "흉골", "심장", "대동맥", "폐", "기관", "식도", "위", "십이지장", "공장", "회장", "맹장", "결장", "직장", "간", "담낭", "췌장", "침샘", "신장", "방광", "피부", "유선", "골격근", "혀", "투여 부위", "육안 이상 부위"];
const ORGANS_SEX = { M: ["정소", "부고환", "전립선", "정낭"], F: ["난소", "자궁", "질"] };
export const STAINS = ["H&E", "PAS", "Masson's trichrome", "Sirius red", "Oil Red O", "Congo red", "Perls(철)", "Toluidine blue", "면역조직화학(IHC)", "면역형광(IF)"];
export type Sex = "M" | "F";

/** 기관이 정한 한 분석의 설정. 금액·무료·항목은 "구역|이름" 한 줄 이름표로 가리킨다 */
export type AnaSheet = {
  /** 안 하는 항목 */
  off: string[];
  /** 기관이 추가한 이름 (영역·fixed·organ·stain·val) */
  own: Record<string, string[]>;
  basis: Record<string, string>;
  price: Record<string, number>;
  free: string[];
  /** 한 플레이트(런)에 올리는 검체 수 */
  cap: number | null;
  qcCycle: string; qcFree: number | null;
  pre: string[]; main: string[]; split: boolean;
  animal: string; organsOff: Record<string, string[]>;
  make: "organ" | "slide"; read: "organ" | "animal"; perSlide: number | null;
};

export function emptySheet(key: string): AnaSheet {
  const sp = ANALYSES[key];
  return {
    off: [], own: {}, basis: Object.fromEntries((sp?.basis ?? []).map(([k, o]) => [k, o[0]])), price: {}, free: [], cap: null, qcCycle: QC_CYCLES[0], qcFree: null,
    pre: sp?.val ? [...VAL_PRE[sp.val]] : [], main: sp?.val ? [...VAL_ITEMS[sp.val]] : [], split: false,
    animal: HISTO_ANIMALS[0], organsOff: {}, make: "organ", read: "organ", perSlide: null,
  };
}

/** 견적서에서 고른 것. 검체 수(n)는 OtherDesign.n 을 쓴다 */
export type AnaPick = {
  on: string[];
  m: number;
  /** QC 횟수 (측정한 날 수·런 수) */
  runs: number;
  female: number | null;
  /** 의뢰자가 요청한 마리당 장기 수. null 이면 기본 장기 수 */
  organs: number | null;
  /** 직접 고친 수량 */
  qty: Record<string, number>;
};
/** 견적서에 담는 사본. use 가 꺼져 있으면 1식 금액으로 견적한다 */
export type AnaUse = { key: string; use: boolean; /** 고른 항목과 수량을 기관이 확인했는가 */ ok?: boolean; sheet: AnaSheet; pick: AnaPick };

export const areaItems = (key: string, s: AnaSheet, area: string): string[] => [...(ANALYSES[key]?.areas.find(([a]) => a === area)?.[1] ?? []), ...(s.own[area] ?? [])];
export const fixedOf = (key: string, s: AnaSheet): string[] => [...(ANALYSES[key]?.fixed ?? []), ...(s.own.fixed ?? [])];
export const valItems = (key: string, s: AnaSheet): string[] => { const v = ANALYSES[key]?.val; return v ? [...VAL_ITEMS[v], ...(s.own.val ?? [])] : []; };
export const stainsOf = (s: AnaSheet): string[] => [...STAINS, ...(s.own.stain ?? [])];
export function organList(s: AnaSheet, animal: string, sex: Sex): string[] {
  const rodent = /랫드|마우스/.test(animal);
  return [...ORGANS.filter((o) => !(o === "하더샘" && !rodent) && !(o === "담낭" && /랫드/.test(animal))), ...ORGANS_SEX[sex], ...(s.own.organ ?? [])];
}
export const organCount = (s: AnaSheet, sex: Sex, animal = s.animal): number => { const off = s.organsOff[`${animal}|${sex}`] ?? []; return organList(s, animal, sex).filter((o) => !off.includes(o)).length; };
/** 수컷·암컷 마리 수 (암컷을 안 적으면 반씩) */
export const sexes = (n: number, p: AnaPick): [m: number, f: number] => { const f = Math.min(n, p.female ?? Math.floor(n / 2)); return [n - f, f]; };

export type AnaLine = { id: string; group: string; label: string; unit: string; qty: number; price: number | null; free: boolean; amount: number };
type Slot = { id: string; group: string; label: string; unit: string };

/** 이 분석이 견적서에 낼 수 있는 줄 전부 (설정 화면 오른쪽 목록과 견적서 고르기가 같이 쓴다) */
export function anaSlots(key: string, s: AnaSheet): Slot[] {
  const sp = ANALYSES[key];
  if (!sp) return [];
  const out: Slot[] = [];
  const add = (id: string, group: string, label: string, unit: string) => out.push({ id, group, label, unit });
  if (sp.histo) {
    const mk = s.make === "organ" ? "장기당" : "슬라이드당";
    add("histo|make", "제작·판독", "슬라이드 제작", mk);
    add("histo|read", "제작·판독", "판독", s.read === "organ" ? "장기당" : "마리당");
    for (const x of stainsOf(s)) if (!s.off.includes(`stain|${x}`)) add(`stain|${x}`, "염색", x, mk);
  } else if (sp.val) {
    if (s.split) {
      for (const x of valItems(key, s)) if (s.pre.includes(x)) add(`pre|${x}`, "validation 예비시험", x, "1식");
      for (const x of valItems(key, s)) if (s.main.includes(x)) add(`main|${x}`, "validation 본시험", x, "1식");
    } else {
      if (s.pre.length) add("val|pre", "validation", "validation 예비시험", "1식");
      if (s.main.length) add("val|main", "validation", "validation 본시험", "1식");
    }
    for (const [x, u] of VAL_RUNS[sp.val]) if (!s.off.includes(`run|${x}`)) add(`run|${x}`, sp.val === "f" ? "시험 중 조제물분석" : "샘플 분석", x, u);
  } else {
    const plate = s.basis["계산 기준"] === "플레이트(런)당";
    for (const [a] of sp.areas) {
      for (const x of areaItems(key, s, a)) if (!s.off.includes(`${a}|${x}`)) add(`${a}|${x}`, a, x, plate ? "플레이트당" : sp.unit);
      if (sp.panel) add(`${a}|패널`, a, `${a} 패널`, plate ? "플레이트당" : "샘플당");
    }
  }
  for (const x of fixedOf(key, s)) if (!s.off.includes(`fixed|${x}`)) add(`fixed|${x}`, "고정비", x, "1식");
  if (sp.qc) add("qc|QC", "QC", "QC", s.qcCycle);
  for (const x of REPORTS) if (!s.off.includes(`report|${x}`)) add(`report|${x}`, "보고서", x, "1부");
  return out;
}

const reps = (s: AnaSheet) => ({ "중복(2회)": 2, "삼중(3회)": 3 } as Record<string, number>)[s.basis["반복 측정"] ?? ""] ?? 1;
/** ICH M10: 처음 1,000개의 10%, 그 뒤는 5% */
const isr = (n: number) => Math.ceil(Math.min(n, 1000) * 0.1 + Math.max(0, n - 1000) * 0.05);

/** 고치지 않았을 때의 수량 */
export function baseQty(u: AnaUse, id: string, n: number): number {
  const { key, sheet: s, pick: p } = u;
  const sp = ANALYSES[key];
  const at = id.indexOf("|"), zone = id.slice(0, at), name = id.slice(at + 1);
  if (zone === "fixed" || zone === "report" || zone === "val" || zone === "pre" || zone === "main") return 1;
  const plate = s.basis["계산 기준"] === "플레이트(런)당";
  const plates = s.cap ? Math.ceil(n / s.cap) : 0;
  if (zone === "qc") return s.qcCycle === QC_CYCLES[2] ? 1 : s.qcCycle === QC_CYCLES[1] && plates ? plates : p.runs;
  if (zone === "run") return name === "ISR 재분석" ? isr(n) : name === "대사체 확인" || name === "PK 파라미터 계산" ? 1 : n;
  if (zone === "histo" || zone === "stain") {
    const [m, f] = sexes(n, p);
    if (id === "histo|read" && s.read === "animal") return n;
    const per = (x: number) => (zone === "stain" || id === "histo|make") && s.make === "slide" ? (s.perSlide ? Math.ceil(x / s.perSlide) : 0) : x;
    return p.organs != null ? n * per(p.organs) : m * per(organCount(s, "M")) + f * per(organCount(s, "F"));
  }
  if (plate) return plates;
  switch (key) {
    case "유전자·분자 분석": return n * (zone === "추출" ? 1 : reps(s)) * (/^qPCR/.test(name) && s.basis["qPCR 계산"] === "유전자 × 샘플" ? p.m : 1);
    case "영상 촬영·영상 분석": return s.basis["계산 기준"] === "촬영 1회 고정" ? p.m : n * p.m;
    case "생리·기능·행동 측정": return s.basis["계산 기준"] === "마리당 일괄" ? n : n * p.m;
    case "위탁 보관": return n * p.m;
    case "다지점시험": return s.basis["계산 기준"] === "1식" ? 1 : n;
    case "조직교차반응성(인체 조직)": return 1;
    case "인체첩포시험": return name === "피험자 1명" ? n : 1;
    default: return n * reps(s);
  }
}

/** 염색 단가를 안 적은 특수염색은 "특수염색 추가" 단가로 */
const priceOf = (s: AnaSheet, id: string): number | null => s.price[id] ?? (id.startsWith("stain|") && id !== "stain|H&E" ? s.price["histo|special"] ?? null : null);

/** 고른 줄의 수량과 금액. 단가가 없으면 price null (금액 없음) */
export function anaLines(u: AnaUse, n: number): AnaLine[] {
  return anaSlots(u.key, u.sheet).filter((x) => u.pick.on.includes(x.id)).flatMap((x) => {
    // H&E 는 제작 단가에 든 것으로 본다. 따로 적은 금액이 있을 때만 줄이 된다
    if (x.id === "stain|H&E" && u.sheet.price[x.id] == null) return [];
    const free = u.sheet.free.includes(x.id) || (x.id === "qc|QC" && u.sheet.qcFree != null && n >= u.sheet.qcFree);
    const price = free ? 0 : priceOf(u.sheet, x.id);
    const qty = u.pick.qty[x.id] ?? baseQty(u, x.id, n);
    return [{ ...x, qty, price, free, amount: Math.round((price ?? 0) * qty) }];
  });
}
export const anaTotal = (u: AnaUse, n: number): number => anaLines(u, n).reduce((a, l) => a + l.amount, 0);
const MEASURED = (id: string) => !/^(fixed|qc|report)\|/.test(id);
/** 견적을 낼 수 없는 까닭이 있는가: 잰 항목이 없거나, 단가·수량이 빈 줄이 있다 */
export function anaOpen(u: AnaUse, n: number): boolean {
  const L = anaLines(u, n);
  return !L.some((l) => MEASURED(l.id)) || L.some((l) => l.price == null || (l.qty <= 0 && !l.free && u.pick.qty[l.id] !== 0));
}

/** 견적서에 보일 줄: 영역마다 한 줄, 고정비·QC·보고서는 이름대로 */
export function anaRows(u: AnaUse, n: number): { label: string; note: string; amount: number }[] {
  const L = anaLines(u, n), out: { label: string; note: string; amount: number }[] = [];
  const qty = (l: AnaLine) => `${l.qty.toLocaleString("ko-KR")} × ${(l.price ?? 0).toLocaleString("ko-KR")}`;
  for (const g of [...new Set(L.map((l) => l.group))]) {
    const xs = L.filter((l) => l.group === g);
    const each = !MEASURED(xs[0].id) || xs.length === 1 || g === "제작·판독" || g === "염색" || !ANALYSES[u.key].areas.some(([a]) => a === g) && !g.startsWith("validation ");
    if (each) for (const l of xs) out.push({ label: MEASURED(l.id) && ANALYSES[u.key].areas.some(([a]) => a === g) && l.label !== `${g} 패널` ? `${g} · ${l.label}` : l.label, note: l.free ? "포함" : l.unit === "1식" || l.unit === "1부" ? l.unit : `${l.unit}, ${qty(l)}`, amount: l.amount });
    else out.push({ label: g, note: `${xs.map((l) => l.label).join(", ")} (${xs.length}개)`, amount: xs.reduce((a, l) => a + l.amount, 0) });
  }
  const kit = ["키트", "조영제·발광 기질"].find((k) => u.sheet.basis[k] === "실비 별도");
  if (kit && out.length) out[0].note += `, ${kit} 실비 별도`;
  return out;
}

/* ── 요청과 연결 ── */

const FORMU = "조제물분석", OTHER = "기타(임상병리·조직병리 등)", BIO = "PK/TK/ADME·생체시료분석";
/** 시험 표준의 한 줄이 어느 분석의 어느 줄인지. focus 가 있으면 그 줄만 견적한다 */
export function analysisOf(itemKey: string): { key: string; focus?: string[] } | null {
  const [cat, item] = itemKey.split("::");
  if (cat === FORMU) return ["함량", "균질성", "안정성"].includes(item) ? { key: "조제물분석·validation", focus: [`run|${item}`] } : item === "검량선" ? { key: "조제물분석·validation", focus: ["main|검량선(직선성)"] } : null;
  if (cat === OTHER) return item === "시험물질·조제물 분석" ? { key: "조제물분석·validation" } : ANALYSES[item] ? { key: item } : null;
  if (cat === BIO) {
    const f = ({ "생체시료 분석법 개발": "fixed|분석법 개발", "분석법 검증(Full)": "val|main", "검체 분석": "run|샘플 분석" } as Record<string, string>)[item];
    return f ? { key: "약물·대사체 정량", focus: [f] } : null;
  }
  return null;
}
/** 저장할 때 시험 표준에 있어야 하는 줄 (요청과 맞추는 자리) */
export function catalogKeysOf(key: string, s: AnaSheet): { itemKey: string; price: number | null }[] {
  if (key === "조제물분석·validation") return ["함량", "균질성", "안정성"].flatMap((x) => (s.price[`run|${x}`] != null ? [{ itemKey: `${FORMU}::${x}`, price: s.price[`run|${x}`] }] : []));
  return Object.keys(s.price).length ? [{ itemKey: `${OTHER}::${key}`, price: null }] : [];
}

const norm = (x: string) => x.toLowerCase().replace(/[\s·()\-_]/g, "");
/** 처음 고른 줄: 요청 글에 나온 항목. 임상병리는 요청에 항목이 없으면 전 영역(패널 단가가 있으면 패널), 조직병리는 H&E 제작과 판독 */
export function firstPick(key: string, s: AnaSheet, text: string, focus?: string[]): AnaPick {
  const slots = anaSlots(key, s), ids = new Set(slots.map((x) => x.id)), t = norm(text);
  const pick: AnaPick = { on: [], m: 1, runs: 1, female: null, organs: null, qty: {} };
  if (focus) return { ...pick, on: focus.filter((id) => ids.has(id)) };
  const sp = ANALYSES[key];
  let on: string[] = [];
  if (sp.histo) on = ["histo|make", "histo|read", "stain|H&E", ...slots.filter((x) => x.id.startsWith("stain|") && x.label !== "H&E" && t.includes(norm(x.label.replace(/\(.*/, "")))).map((x) => x.id)];
  else {
    const hit = (x: Slot) => { const w = norm(x.label.replace(/\(.*/, "")); return w.length >= 2 && t.includes(w); };
    on = slots.filter((x) => MEASURED(x.id) && !x.id.endsWith("|패널") && hit(x)).map((x) => x.id);
    if (key === "임상병리") {
      const asked = sp.areas.filter(([a]) => t.includes(norm(a)));
      if (!on.length || asked.length) for (const [a] of asked.length ? asked : sp.areas) {
        if (on.some((id) => id.startsWith(`${a}|`))) continue;
        on.push(...(s.price[`${a}|패널`] != null ? [`${a}|패널`] : slots.filter((x) => x.group === a && !x.id.endsWith("|패널")).map((x) => x.id)));
      }
    }
    if (key === "조직교차반응성(인체 조직)" && !on.length) on = ["인체 조직 패널|권고 조직 목록 전체"];
    if (key === "인체첩포시험" && !on.length) on = ["구성|피험자 1명"];
    if (key === "다지점시험" && !on.length) on = slots.filter((x) => x.group === "항목").map((x) => x.id);
  }
  if (sp.histo) {
    // 요청 글에 적힌 장기가 있으면 그 수로 시작한다. "간"은 "기간"과 섞이지 않게 낱말로만 본다
    const asked = organList(s, s.animal, "M").filter((o) => (o === "간" ? /(^|[\s,·/])간([과와,·/\s]|$)/.test(text) : norm(o).length >= 2 && t.includes(norm(o)))).length;
    if (asked) pick.organs = asked;
  }
  const genes = sp.m === "유전자 수" ? /유전자[^\d.,]{0,12}(\d{1,4})\s*(?:개|종)/.exec(text) : null;
  if (genes) pick.m = Number(genes[1]);
  const priced = (id: string) => s.price[id] != null || s.free.includes(id);
  const rest = slots.filter((x) => (x.group === "고정비" && !sp.val) || x.group === "QC" || x.id === "report|정식 보고서" ? priced(x.id) : x.id === "report|raw data" && s.free.includes(x.id)).map((x) => x.id);
  return { ...pick, on: [...on.filter((id) => ids.has(id)), ...rest] };
}

/** 이 시험에 기관의 분석 단가를 붙인다. 단가가 없거나 맞는 분석이 아니면 null. 1식 금액이 있는 시험은 항목 단가로 금액이 다 나올 때만 항목 단가로 시작한다 */
export function anaFor(sheets: Readonly<Record<string, AnaSheet>>, itemKey: string, text: string, n: number, hasLot: boolean): AnaUse | null {
  const hit = analysisOf(itemKey);
  const sheet = hit && sheets[hit.key];
  if (!hit || !sheet || !Object.keys(sheet.price).length) return null;
  const u: AnaUse = { key: hit.key, use: true, sheet: structuredClone(sheet), pick: firstPick(hit.key, sheet, text, hit.focus) };
  // 이 줄의 단가가 없으면(예: 검량선을 묶음 금액으로만 정한 기관) 시험 표준의 금액을 그대로 쓴다
  if (hit.focus && (!u.pick.on.length || u.pick.on.some((id) => sheet.price[id] == null))) return null;
  const free = anaLines(u, Math.max(1, n));
  return { ...u, use: !hasLot || (free.some((l) => MEASURED(l.id)) && free.every((l) => l.price != null)) };
}

/* ── 저장 값 정리 ── */

const str = (v: unknown, max = 60) => (typeof v === "string" ? v.trim().replaceAll("|", "/").slice(0, max) : "");
const id = (v: unknown) => (typeof v === "string" && v.includes("|") ? v.slice(0, 130) : "");
const ids = (v: unknown, max = 300) => (Array.isArray(v) ? [...new Set(v.map(id).filter(Boolean))].slice(0, max) : []);
const names = (v: unknown, max = 60) => (Array.isArray(v) ? [...new Set(v.map((x) => str(x)).filter(Boolean))].slice(0, max) : []);
const num = (v: unknown, max: number): number | null => { const n = v === "" || v == null ? NaN : Number(v); return Number.isFinite(n) && n >= 0 ? Math.min(max, Math.round(n)) : null; };
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const nums = (v: unknown, max: number) => Object.fromEntries(Object.entries(obj(v)).slice(0, 400).flatMap(([k, x]) => { const n = num(x, max); return id(k) && n != null ? [[id(k), n]] : []; }));

export function cleanAnaSheet(key: string, v: unknown): AnaSheet {
  const o = obj(v), e = emptySheet(key), sp = ANALYSES[key];
  const own = Object.fromEntries(Object.entries(obj(o.own)).slice(0, 12).map(([k, x]) => [str(k), names(x)] as const).filter(([k, x]) => k && x.length));
  const val = sp?.val ? [...VAL_ITEMS[sp.val], ...(own.val ?? [])] : [];
  const basis = obj(o.basis);
  return {
    off: ids(o.off), own,
    basis: Object.fromEntries((sp?.basis ?? []).map(([k, opts]) => [k, opts.includes(String(basis[k])) ? String(basis[k]) : opts[0]])),
    price: nums(o.price, 99_999_999_999), free: ids(o.free),
    cap: num(o.cap, 9999) || null, qcCycle: QC_CYCLES.includes(String(o.qcCycle)) ? String(o.qcCycle) : e.qcCycle, qcFree: num(o.qcFree, 99999) || null,
    pre: Array.isArray(o.pre) ? names(o.pre).filter((x) => val.includes(x)) : e.pre, main: Array.isArray(o.main) ? names(o.main).filter((x) => val.includes(x)) : e.main, split: o.split === true,
    animal: HISTO_ANIMALS.includes(String(o.animal)) ? String(o.animal) : e.animal,
    organsOff: Object.fromEntries(Object.entries(obj(o.organsOff)).filter(([k]) => HISTO_ANIMALS.some((a) => k === `${a}|M` || k === `${a}|F`)).map(([k, x]) => [k, names(x, 80)])),
    make: o.make === "slide" ? "slide" : "organ", read: o.read === "animal" ? "animal" : "organ", perSlide: num(o.perSlide, 99) || null,
  };
}
export function cleanAnaUse(v: unknown): AnaUse | undefined {
  const o = obj(v), key = String(o.key ?? "");
  if (!ANALYSES[key]) return undefined;
  const p = obj(o.pick);
  return {
    key, use: o.use !== false, ...(o.ok === true ? { ok: true } : {}), sheet: cleanAnaSheet(key, o.sheet),
    pick: { on: ids(p.on), m: num(p.m, 9999) ?? 1, runs: num(p.runs, 9999) ?? 1, female: num(p.female, 99999), organs: num(p.organs, 999), qty: nums(p.qty, 999_999) },
  };
}
