/**
 * 갈래별 시험 설계 (2026-11-07). 견적 요청의 네 갈래(Tox·PD·PK·Other)에 맞춰
 * 시험 목록(카탈로그)·견적서·회신이 같은 칸을 쓴다.
 *
 * - 독성(Tox): 기존 군 구성(대조·시험, 암수 각, 회복군)과 추가 비용 단가. 여기서는 따로 두지 않는다
 * - 효력(PD): 질환 모델, 역할별 군(정상·부형제·양성대조·시험), 주 단위 일정, 비용 다섯 칸
 * - 약동학(PK): 시험 종류, 용량군, 채혈 시점, 검체, 분석법, 파라미터. 검체 수 × 검체당 단가
 * - 개별 분석(Other): 검체 수 × 검체당 단가 + 시료 접수·보고서
 *
 * 시험 목록에는 cro_catalog.extra.kd 에, 견적서에는 DocTest.kd 에 같은 모양으로 저장한다 (DB 변경 없음).
 * 숫자 기본값은 두지 않는다. 기관이 적은 값만 쓴다.
 * 이 파일은 DB·화면을 모른다.
 */
import { cleanAnaUse, type AnaUse } from "./analysis";
import { kindOfCategory, type Kind } from "./study-kinds";

export { kindOfCategory, type Kind };

/* ── 효력 ───────────────────────────────────────────── */

export type PdRole = "normal" | "vehicle" | "positive" | "test";
export const PD_ROLE: Record<PdRole, string> = { normal: "정상", vehicle: "대조", positive: "양성대조", test: "시험" };
export type PdGroup = { id: string; label: string; role: PdRole; treat: string; n: number; dose: string; /** 유발 (예: DSS). 비우거나 "없음"이면 정상군 (0047 모델 표준) */ induce?: string };

/** 비용 다섯 칸. 키는 회신 design.extra 의 cost_* 와 같다 (lib/efficacy.ts COST_PARTS) */
export type CostKey = "cost_animal" | "cost_dosing" | "cost_eval" | "cost_path" | "cost_report";
export const COST_KEYS: CostKey[] = ["cost_animal", "cost_dosing", "cost_eval", "cost_path", "cost_report"];
export const COST_LABEL: Record<CostKey, [string, string]> = {
  cost_animal: ["동물·모델 유발", "동물, 순화, 질환 유발"],
  cost_dosing: ["투여·관찰", "조제, 투여, 관찰, 사육"],
  cost_eval: ["평가·분석", "기능 평가, 생화학, 영상"],
  cost_path: ["병리", "부검, 조직 처리, 판독"],
  cost_report: ["보고서·통계", "통계, 보고서, 원자료"],
};
export type Money5 = Record<CostKey, number | null>;
export const EMPTY5: Money5 = { cost_animal: null, cost_dosing: null, cost_eval: null, cost_path: null, cost_report: null };

/** 일 단위 스키마 한 줄 (0047 모델 표준). from·to 는 D0 기준 일(순화는 음수). mark: 기간 막대, 매일 점, 한 시점 */
export type DayLane = { id: string; name: string; from: number; to: number; mark: "bar" | "dots" | "point" };
/** 평가항목 한 줄 (0047). 문장 칸은 견적서 평가항목 쪽에 그대로 나간다. optional 은 표준가에 넣지 않는 선택 항목 */
export type PdEval = {
  id: string; item: string; when: string; freq: string; method: string; target: string; optional?: boolean;
  /** 검체 수를 셀 단가 사용량 줄 (pdUseKey). 없으면 이름이 맞는 줄 */
  use?: string;
  /** 점수 기준표 (예: DAI). 첫 열이 점수 */
  scale?: PdScale;
};
export type PdScale = { cols: string[]; rows: string[][] };
/** 사용량 줄 이름표 (평가항목이 가리킬 때) */
export const pdUseKey = (u: { itemId: string; label?: string }) => `${u.itemId}|${u.label ?? ""}`;
/** 모델 표준 머리 요약 (동물·투여·기간 한 줄씩. 유발은 induction) */
export type PdBrief = { animal: string; dosing: string; period: string };
/** 단가표 사용량 규칙 (lib/pd-price.ts PriceUse 와 같은 모양) */
export type PdUse = { itemId: string; who: "all" | "induced" | "dosed" | "none"; times: number; per: number; bucket?: CostKey; label?: string; /** times 가운데 같은 날 2회째부터인 회수 (0061) */ again?: number };

/** 주 단위 일정 한 줄. start 는 0부터, point 는 그 주의 한 시점(평가·부검) */
export type Lane = { id: string; name: string; start: number; weeks: number; point?: boolean };

export type PdDesign = {
  model: string;
  induction: string;
  groups: PdGroup[];
  lanes: Lane[];
  endpoints: string[];
  /** 표준 설계(시험 목록의 군 수) 그대로일 때 비용 */
  costs: Money5;
  /** 군이 하나 늘거나 줄 때 칸마다 더하거나 빼는 금액 */
  perGroup: Money5;
  /** 동물 한 마리가 늘거나 줄 때 (동물·모델 유발 칸에 더한다) */
  perAnimal: number | null;
  /** 견적서에서 칸 금액을 직접 고친 값 (계산값 대신) */
  override?: Partial<Money5>;
  /** 0047 모델 표준: 일 단위 스키마, 평가항목 상세, 단가표 사용량, 머리 요약. 있으면 표준가를 단가표로 계산한다 */
  days?: DayLane[];
  evals?: PdEval[];
  uses?: PdUse[];
  brief?: PdBrief;
  /** 견적서 평가항목 쪽 "결과 보고" 문단 (줄바꿈으로 문단) */
  report?: string;
};

/* ── 약동학 ─────────────────────────────────────────── */

export const PK_TYPES = ["단회 PK", "반복 PK", "조직분포", "생체이용률(BA)", "배설"];
export const PK_TIMES = ["5분", "15분", "30분", "1시간", "2시간", "4시간", "6시간", "8시간", "12시간", "24시간", "48시간"];
export const PK_MATRIX = ["혈장", "혈청", "전혈", "뇨", "분변", "조직"];
export const PK_PARAMS = ["Cmax", "Tmax", "AUC", "T½", "CL", "Vd", "F(%)"];
export type PkGroup = { id: string; label: string; route: string; dose: string; n: number };
/** serial 한 마리에서 모든 시점, sparse 시점마다 나눠 채혈, terminal 시점마다 희생 (군 마릿수가 시점당 마릿수) */
export type PkCollect = "serial" | "sparse" | "terminal";
export const PK_COLLECT: [PkCollect, string][] = [["serial", "연속채혈"], ["sparse", "교차채혈"], ["terminal", "시점별 희생"]];
export type PkDesign = {
  types: string[];
  groups: PkGroup[];
  times: string[];
  matrix: string[];
  /** 채혈 방식 (2026-12-23). 없으면 연속채혈로 센다 */
  collect?: PkCollect;
  /** 교차채혈: 한 군에서 시점마다 채혈하는 마릿수 */
  perPoint?: number;
  /** 뇨·분변을 모으는 구간 수. 없으면 채혈 시점 수로 센다 */
  excreta?: number;
  /** have: 의뢰자 분석법 있음, dev: 분석법 개발 필요 */
  method: "have" | "dev" | "";
  params: string[];
  /** 동물 실험(투여·채혈) 금액 */
  animal: number | null;
  /** 검체당 분석 단가 */
  perSample: number | null;
  /** 분석법 개발 금액 */
  dev: number | null;
  /** 파라미터 분석·보고서 */
  report: number | null;
};

/* ── 개별 분석 ──────────────────────────────────────── */

export type OtherDesign = {
  /** 시료 설명 (예: 랫드 간·신장) */
  sample: string;
  n: number;
  perSample: number | null;
  /** 시료 접수·보관 */
  setup: number | null;
  report: number | null;
  /** 기관이 정한 분석 항목 단가로 낸 견적 (0061, lib/analysis). use 가 켜져 있으면 위 금액 칸은 쓰지 않는다 */
  ana?: AnaUse;
};

/* ── 독성 표준 설계 (2026-11-26) ────────────────────── */

/**
 * 독성 군마다 이름·용량·회복 동물 여부. 군 수·마릿수는 시험 목록 칸(groups_ctrl·groups_test·per_sex·recovery_*)이 정하고,
 * 여기는 그 순서(대조군 먼저)대로 같은 번째 군에 붙는다. rec 가 없으면 대조군·최고용량군에 회복 동물 (lib/quote-doc standardGroups)
 */
export type ToxGroup = { label: string; dose: string; rec?: boolean };
export type ToxDesign = { groups: ToxGroup[] };

export type KindDesign = { pd?: PdDesign; pk?: PkDesign; other?: OtherDesign; tox?: ToxDesign };

/** 의뢰자 원안 (받은 요청에서 만든 견적서). 표시와 달라진 칸 비교에 쓴다 */
export type Orig = {
  /** [칸 이름, 의뢰자가 적은 값] */
  lines: [string, string][];
  groups?: number;
  perGroup?: number;
  times?: number;
  samples?: number;
};

/* ── 기본 설계 (숫자는 비워 둔다) ──────────────────── */

let seq = 0;
const id = (p: string) => `${p}${Date.now().toString(36)}${(++seq).toString(36)}`;

/** 시험 목록 기존 칸(군 수·마릿수·유발 방법)에서 효력 설계 틀을 만든다 */
export function pdFrom(c: { groups_ctrl: number | null; groups_test: number | null; per_sex: number | null; method: string | null; dosing: string | null; weeks: number | null; extra: Record<string, unknown> }): PdDesign {
  const ex = (k: string) => (typeof c.extra[k] === "string" ? (c.extra[k] as string) : "");
  const induction = ex("induction");
  const pos = ex("positiveControl");
  const n = c.per_sex ?? 0;
  const tests = Math.max(1, c.groups_test ?? 1);
  const by = induction ? `${induction.split(/[ ,]/)[0]} 유발 후` : "유발 후";
  const groups: PdGroup[] = [
    { id: "g1", label: "정상군", role: "normal", treat: "유발 없음", n, dose: "" },
    { id: "g2", label: "부형제군", role: "vehicle", treat: `${by} 부형제`, n, dose: "" },
    ...(pos ? [{ id: "g3", label: "양성대조군", role: "positive" as PdRole, treat: `${by} ${pos}`, n, dose: "" }] : []),
    ...Array.from({ length: tests }, (_, i) => ({
      id: `g${(pos ? 4 : 3) + i}`, label: tests === 1 ? "시험물질군" : `시험물질군 ${["저", "중", "고"][i] ?? i + 1}`, role: "test" as PdRole, treat: `${by} 시험물질`, n, dose: "",
    })),
  ];
  const costs = { ...EMPTY5 };
  for (const k of COST_KEYS) { const v = ex(k); if (/^\d+$/.test(v)) costs[k] = Number(v); }
  return {
    model: c.method ?? "", induction, groups, lanes: [], endpoints: ex("endpoints").split(/[,·]/).map((s) => s.trim()).filter(Boolean).slice(0, 20),
    costs, perGroup: { ...EMPTY5 }, perAnimal: null,
  };
}

export function emptyPk(): PkDesign {
  return { types: [], groups: [], times: [], matrix: [], method: "", params: [], animal: null, perSample: null, dev: null, report: null };
}
export function emptyOther(perSample: number | null = null): OtherDesign {
  return { sample: "", n: 0, perSample, setup: null, report: null };
}

/** 효력 일정 기본 줄 이름 (주 수는 비워 둔다) */
export function pdLanes(): Lane[] {
  return [
    { id: "l1", name: "순화", start: 0, weeks: 1 },
    { id: "l2", name: "유발", start: 1, weeks: 1 },
    { id: "l3", name: "투여", start: 1, weeks: 2 },
    { id: "l4", name: "부검", start: 3, weeks: 1, point: true },
  ];
}

export const newPdGroup = (role: PdRole, n: number): PdGroup => ({ id: id("g"), label: role === "test" ? "시험물질군" : `${PD_ROLE[role]}군`, role, treat: "", n, dose: "" });
export const newPkGroup = (n: number): PkGroup => ({ id: id("g"), label: "투여군", route: "", dose: "", n });

/** "2", "2군", "IV 1군, PO 1군" → 첫 정수(1~20). 없으면 undefined */
export function firstInt(t: string, max: number): number | undefined {
  const m = t.match(/\d{1,4}/);
  const n = m ? Number(m[0]) : NaN;
  return Number.isInteger(n) && n >= 1 && n <= max ? n : undefined;
}

/**
 * 의뢰자가 적은 군 수·군당 마릿수로 약동학 군을 맞춘다 (순수 함수).
 * 기관 표준 군(이름·경로·용량)은 앞에서부터 그대로 두고, 모자라면 군을 더하고 남으면 뒤에서 뺀다.
 * 군당 마릿수를 적었으면 모든 군에 그 수를 쓴다. 둘 다 없으면 표준 그대로.
 */
/** 요청한 군 수·군당 마릿수에 맞춘다. 늘릴 때는 시험물질군을 더하고, 줄일 때는 뒤쪽 시험물질군부터 뺀다 */
export function fitPdGroups(from: PdGroup[], groups?: number, perGroup?: number): PdGroup[] {
  const out = from.map((g) => (perGroup ? { ...g, n: perGroup } : g));
  while (groups && out.length < groups) out.push({ ...newPdGroup("test", perGroup ?? out[0]?.n ?? 0), treat: out.find((g) => g.role === "test")?.treat ?? "" });
  while (groups && out.length > groups) { const i = out.map((g) => g.role).lastIndexOf("test"); if (i < 0) break; out.splice(i, 1); }
  return out;
}

export function pkGroupsFromRequest(groups: PkGroup[], count?: number, perGroup?: number): PkGroup[] {
  if (!count && !perGroup) return groups;
  const target = count ?? groups.length;
  const n = perGroup ?? groups[0]?.n ?? 0;
  const out = groups.slice(0, target).map((g) => ({ ...g, n: perGroup ?? g.n }));
  while (out.length < target) out.push(newPkGroup(n));
  return out;
}

/* ── 금액 ───────────────────────────────────────────── */

const v0 = (x: number | null | undefined) => (typeof x === "number" && Number.isFinite(x) ? x : 0);
const animals = (gs: { n: number }[]) => gs.reduce((a, g) => a + v0(g.n), 0);

export type Part = { key: CostKey; label: string; desc: string; base: number | null; adj: string; calc: number; amount: number; changed: boolean };

/**
 * 효력 비용 다섯 칸. 기준가(시험 목록) + 군 수 차이 × 군당 금액 (+ 동물 수 차이 × 마리당 금액, 동물 칸).
 * 견적서에서 칸 금액을 직접 고쳤으면 그 금액
 */
export function pdParts(cur: PdDesign, std: PdDesign | undefined): Part[] {
  const s = std ?? cur;
  const dg = cur.groups.length - s.groups.length;
  const stdPer = s.groups[0]?.n ?? 0;
  // 표준에 있던 군은 그 군의 마릿수, 새 군은 표준 군당 마릿수와 비교한다 (빠진 군은 군당 금액으로 뺀다)
  const stdById = new Map(s.groups.map((g) => [g.id, g]));
  const da = cur.groups.reduce((a, g) => a + v0(g.n) - (stdById.get(g.id)?.n ?? stdPer), 0);
  return COST_KEYS.map((key) => {
    const base = s.costs[key];
    let calc = v0(base) + dg * v0(s.perGroup[key]);
    const bits: string[] = [];
    if (dg && s.perGroup[key]) bits.push(`${s.groups.length}군 → ${cur.groups.length}군`);
    if (key === "cost_animal" && da && s.perAnimal) { calc += da * s.perAnimal; bits.push(`동물 ${da > 0 ? "+" : ""}${da}마리`); }
    const o = cur.override?.[key];
    const amount = typeof o === "number" ? o : Math.max(0, calc);
    return { key, label: COST_LABEL[key][0], desc: COST_LABEL[key][1], base, adj: typeof o === "number" ? "직접 고침" : bits.join(", "), calc: Math.max(0, calc), amount, changed: amount !== v0(base) };
  });
}

const EXCRETA = ["뇨", "분변"];
type PkPlan = Pick<PkDesign, "times" | "collect" | "perPoint">;
/** 이 군에 드는 동물 수. 시점별 희생은 군 마릿수 × 시점 수 */
export const pkGroupAnimals = (n: number, p: PkPlan): number => (p.collect === "terminal" ? v0(n) * p.times.length : v0(n));
export const pkAnimals = (p: PkDesign): number => p.groups.reduce((a, g) => a + pkGroupAnimals(g.n, p), 0);
/** 군별 마릿수(heads)를 이 채혈 일정으로 채혈할 때의 채혈 횟수 (마리·회) */
export function pkDraws(heads: number[], p: PkPlan): number {
  const T = p.times.length;
  if (p.collect === "terminal") return heads.reduce((a, h) => a + h, 0);
  if (p.collect === "sparse") return heads.reduce((a, h) => a + Math.min(h, v0(p.perPoint)) * T, 0);
  return heads.reduce((a, h) => a + h * T, 0);
}
/** 약동학 검체 수 = 채혈 횟수 × 혈액·조직 검체 종류 + 동물 수 × 뇨·분변 구간 */
export function pkSamples(p: PkDesign): number {
  const heads = p.groups.map((g) => pkGroupAnimals(g.n, p));
  const draws = pkDraws(heads, p);
  const ex = p.excreta ? p.matrix.filter((m) => EXCRETA.includes(m)).length : 0;
  const blood = p.matrix.length - ex;
  return draws * (ex ? blood : Math.max(1, blood)) + pkAnimals(p) * ex * v0(p.excreta);
}
/** 검체 수가 나온 식: "6마리 × 8시점 = 48검체" */
export function pkSampleText(p: PkDesign): string {
  const N = pkSamples(p), T = p.times.length, kinds = p.matrix.length;
  if (!N) return "";
  const ex = p.excreta ? p.matrix.filter((m) => EXCRETA.includes(m)).length : 0;
  const k = kinds - ex > 1 ? ` × 검체 ${kinds - ex}종` : "";
  const body = p.collect === "sparse" ? `${p.groups.length}군 × 시점당 ${v0(p.perPoint)}마리 × ${T}시점${k}`
    : p.collect === "terminal" ? `시점당 ${animals(p.groups)}마리 × ${T}시점${k}` : `${animals(p.groups)}마리 × ${T}시점${k}`;
  const exT = ex ? `${pkAnimals(p)}마리 × ${p.excreta}구간${ex > 1 ? " × 뇨·분변" : ""}` : "";
  return `${[kinds && kinds === ex ? "" : body, exT].filter(Boolean).join(" + ")} = ${N}검체`;
}

/** 표준가 자리에 들어갈 금액 (견적서 "표준가 없음" 판단·목록 표시용). 칸이 하나도 없으면 null */
export function kindStdPrice(kind: Kind, kd: KindDesign | undefined): number | null {
  if (kind === "pd" && kd?.pd) { const c = kd.pd.costs; return COST_KEYS.some((k) => c[k] != null) ? COST_KEYS.reduce((a, k) => a + v0(c[k]), 0) : null; }
  // 표준가 = 고정 비용 + 표준 설계 검체 × 검체당 단가 (2026-11-21: 검체 분석도 표준가에 넣는다)
  if (kind === "pk" && kd?.pk) { const p = kd.pk; return p.perSample == null && p.animal == null ? null : v0(p.animal) + v0(p.report) + pkSamples(p) * v0(p.perSample) + (p.method === "dev" ? v0(p.dev) : 0); }
  if (kind === "other" && kd?.other) { const o = kd.other; return o.perSample == null && o.setup == null ? null : v0(o.setup) + v0(o.report) + o.n * v0(o.perSample); }
  return null;
}

/**
 * 회신 design.extra 에 넣을 값 (cost_* 다섯 칸, exp_* 설계 설명). 비교 보고서가 이 칸을 읽는다.
 * 견적서(달라진 설계)와 시험 목록 초안(기관 표준 그대로) 둘 다 쓴다
 */
export function kdExtra(kind: Kind, kd: KindDesign | undefined, std?: KindDesign): Record<string, string> {
  const out: Record<string, string> = {};
  if (kind === "pd" && kd?.pd) {
    const pd = kd.pd;
    if (COST_KEYS.some((c) => (std?.pd ?? pd).costs[c] != null)) for (const p of pdParts(pd, std?.pd)) out[p.key] = String(p.amount);
    if (pd.groups.length) out.exp_groups = pd.groups.map((g) => `${g.label} ${g.n}`).join(", ").slice(0, 300);
    if (pd.lanes.length) out.exp_schedule = pd.lanes.map((l) => (l.point ? `${l.name} ${l.start + 1}주차` : `${l.name} ${l.weeks}주`)).join(", ").slice(0, 300);
    if (pd.endpoints.length) out.exp_endpoints = pd.endpoints.join(", ").slice(0, 300);
  }
  if (kind === "pk" && kd?.pk) {
    const p = kd.pk;
    const n = pkSamples(p);
    if (n) out.exp_samples = `${p.groups.map((g) => `${g.label} ${g.n}마리`).join(", ")}${p.matrix.length ? ` (${p.matrix.join("·")})` : ""}, ${pkSampleText(p)}`.slice(0, 300);
    if (p.method) out.exp_val = p.method === "dev" ? "분석법 개발 포함" : "의뢰자 분석법 사용";
  }
  return out;
}

/* ── 저장 값 정리 ───────────────────────────────────── */

const MAX = 99_999_999_999;
const s = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const won = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : typeof v === "string" && /^\d{1,13}$/.test(v.trim()) ? Number(v) : NaN;
  return Number.isFinite(n) && n >= 0 && n <= MAX ? Math.round(n) : null;
};
const cnt = (v: unknown, max = 999) => { const n = typeof v === "number" ? v : Number(v); return Number.isFinite(n) ? Math.min(max, Math.max(0, Math.round(n))) : 0; };
const list = (v: unknown, n: number, len = 60) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && !!x.trim()).slice(0, n).map((x) => x.trim().slice(0, len)) : []);
const m5 = (v: unknown): Money5 => { const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>; const out = { ...EMPTY5 }; for (const k of COST_KEYS) out[k] = won(o[k]); return out; };
const ROLES: PdRole[] = ["normal", "vehicle", "positive", "test"];

function cleanPd(v: unknown): PdDesign | undefined {
  if (!v || typeof v !== "object") return undefined;
  const o = v as Record<string, unknown>;
  const ov = o.override && typeof o.override === "object" ? (o.override as Record<string, unknown>) : null;
  const override: Partial<Money5> = {};
  if (ov) for (const k of COST_KEYS) { const x = won(ov[k]); if (x != null) override[k] = x; }
  return {
    model: s(o.model, 120), induction: s(o.induction, 160),
    groups: (Array.isArray(o.groups) ? o.groups : []).slice(0, 16).filter((g) => g && typeof g === "object").map((g, i) => {
      const x = g as Record<string, unknown>;
      const induce = s(x.induce, 40);
      return { id: s(x.id, 40) || `g${i + 1}`, label: s(x.label, 40) || `G${i + 1}`, role: ROLES.includes(x.role as PdRole) ? (x.role as PdRole) : "test", treat: s(x.treat, 80), n: cnt(x.n), dose: s(x.dose, 40), ...(induce ? { induce } : {}) };
    }),
    lanes: (Array.isArray(o.lanes) ? o.lanes : []).slice(0, 8).filter((l) => l && typeof l === "object").map((l, i) => {
      const x = l as Record<string, unknown>;
      return { id: s(x.id, 40) || `l${i + 1}`, name: s(x.name, 30) || "단계", start: cnt(x.start, 104), weeks: Math.max(1, cnt(x.weeks, 104)), ...(x.point === true ? { point: true } : {}) };
    }),
    endpoints: list(o.endpoints, 20, 80),
    costs: m5(o.costs), perGroup: m5(o.perGroup), perAnimal: won(o.perAnimal),
    ...(Object.keys(override).length ? { override } : {}),
    ...cleanPdStd(o),
  };
}

const day = (v: unknown) => { const n = typeof v === "number" ? v : Number(v); return Number.isFinite(n) ? Math.min(400, Math.max(-60, Math.round(n))) : 0; };
const WHO = ["all", "induced", "dosed", "none"] as const;
const MARKS = ["bar", "dots", "point"] as const;

/** 0047 모델 표준 칸 정리. 없으면 빈 객체 (예전 설계는 그대로) */
function cleanScale(v: unknown): PdScale | undefined {
  if (!v || typeof v !== "object") return undefined;
  const o = v as Record<string, unknown>;
  const cols = (Array.isArray(o.cols) ? o.cols : []).slice(0, 6).map((c) => s(c, 30));
  if (cols.length < 2) return undefined;
  const rows = (Array.isArray(o.rows) ? o.rows : []).slice(0, 12).filter(Array.isArray).map((r) => cols.map((_, i) => s((r as unknown[])[i], 40)));
  return { cols, rows };
}

function cleanPdStd(o: Record<string, unknown>): Pick<PdDesign, "days" | "evals" | "uses" | "brief" | "report"> {
  const out: Pick<PdDesign, "days" | "evals" | "uses" | "brief" | "report"> = {};
  if (Array.isArray(o.days)) {
    out.days = o.days.slice(0, 12).filter((l) => l && typeof l === "object").map((l, i) => {
      const x = l as Record<string, unknown>;
      const from = day(x.from), to = day(x.to);
      return { id: s(x.id, 40) || `d${i + 1}`, name: s(x.name, 40) || "단계", from: Math.min(from, to), to: Math.max(from, to), mark: MARKS.includes(x.mark as (typeof MARKS)[number]) ? (x.mark as DayLane["mark"]) : "bar" };
    });
  }
  if (Array.isArray(o.evals)) {
    out.evals = o.evals.slice(0, 30).filter((e) => e && typeof e === "object").map((e, i) => {
      const x = e as Record<string, unknown>;
      const use = s(x.use, 110);
      const scale = cleanScale(x.scale);
      return { id: s(x.id, 40) || `e${i + 1}`, item: s(x.item, 60), when: s(x.when, 40), freq: s(x.freq, 40), method: s(x.method, 160), target: s(x.target, 40), ...(x.optional === true ? { optional: true } : {}), ...(use ? { use } : {}), ...(scale ? { scale } : {}) };
    }).filter((e) => e.item);
  }
  if (Array.isArray(o.uses)) {
    out.uses = o.uses.slice(0, 60).filter((u) => u && typeof u === "object").flatMap((u) => {
      const x = u as Record<string, unknown>;
      const itemId = s(x.itemId, 40);
      if (!itemId) return [];
      const num = (v: unknown, d: number) => { const n = typeof v === "number" ? v : Number(v); return Number.isFinite(n) && n >= 0 ? Math.min(100000, Math.round(n * 100) / 100) : d; };
      const label = s(x.label, 60);
      return [{
        itemId, who: WHO.includes(x.who as (typeof WHO)[number]) ? (x.who as PdUse["who"]) : "all", times: num(x.times, 1), per: num(x.per, 1) || 1, ...(num(x.again, 0) ? { again: Math.min(num(x.again, 0), num(x.times, 1)) } : {}),
        ...(COST_KEYS.includes(x.bucket as CostKey) ? { bucket: x.bucket as CostKey } : {}), ...(label ? { label } : {}),
      }];
    });
  }
  if (o.brief && typeof o.brief === "object") {
    const b = o.brief as Record<string, unknown>;
    out.brief = { animal: s(b.animal, 80), dosing: s(b.dosing, 80), period: s(b.period, 80) };
  }
  if (typeof o.report === "string") {
    const r = o.report.split(/\n+/).map((x) => x.replace(/\s+/g, " ").trim()).filter(Boolean).slice(0, 8).join("\n").slice(0, 1200);
    if (r) out.report = r;
  }
  return out;
}

function cleanPk(v: unknown): PkDesign | undefined {
  if (!v || typeof v !== "object") return undefined;
  const o = v as Record<string, unknown>;
  return {
    types: list(o.types, 8), times: list(o.times, 24, 20), matrix: list(o.matrix, 8), params: list(o.params, 12, 20),
    ...(PK_COLLECT.some(([k]) => k === o.collect) ? { collect: o.collect as PkCollect } : {}),
    ...(cnt(o.perPoint) ? { perPoint: cnt(o.perPoint) } : {}), ...(cnt(o.excreta) ? { excreta: cnt(o.excreta) } : {}),
    groups: (Array.isArray(o.groups) ? o.groups : []).slice(0, 12).filter((g) => g && typeof g === "object").map((g, i) => {
      const x = g as Record<string, unknown>;
      return { id: s(x.id, 40) || `g${i + 1}`, label: s(x.label, 40) || `G${i + 1}`, route: s(x.route, 40), dose: s(x.dose, 40), n: cnt(x.n) };
    }),
    method: o.method === "have" || o.method === "dev" ? o.method : "",
    animal: won(o.animal), perSample: won(o.perSample), dev: won(o.dev), report: won(o.report),
  };
}

function cleanOther(v: unknown): OtherDesign | undefined {
  if (!v || typeof v !== "object") return undefined;
  const o = v as Record<string, unknown>;
  const ana = cleanAnaUse(o.ana);
  return { sample: s(o.sample, 120), n: cnt(o.n, 99999), perSample: won(o.perSample), setup: won(o.setup), report: won(o.report), ...(ana ? { ana } : {}) };
}

function cleanTox(v: unknown): ToxDesign | undefined {
  if (!v || typeof v !== "object") return undefined;
  const o = v as Record<string, unknown>;
  const groups = (Array.isArray(o.groups) ? o.groups : []).slice(0, 40).map((g) => {
    const x = (g && typeof g === "object" ? g : {}) as Record<string, unknown>;
    return { label: s(x.label, 40), dose: s(x.dose, 40), ...(typeof x.rec === "boolean" ? { rec: x.rec } : {}) };
  });
  return groups.some((g) => g.label || g.dose || g.rec != null) ? { groups } : undefined;
}

export function cleanKd(v: unknown): KindDesign | undefined {
  if (!v || typeof v !== "object") return undefined;
  const o = v as Record<string, unknown>;
  const out: KindDesign = {};
  const pd = cleanPd(o.pd), pk = cleanPk(o.pk), other = cleanOther(o.other), tox = cleanTox(o.tox);
  if (pd) out.pd = pd;
  if (pk) out.pk = pk;
  if (other) out.other = other;
  if (tox) out.tox = tox;
  return Object.keys(out).length ? out : undefined;
}

export function cleanOrig(v: unknown): Orig | undefined {
  if (!v || typeof v !== "object") return undefined;
  const o = v as Record<string, unknown>;
  const lines = (Array.isArray(o.lines) ? o.lines : []).slice(0, 12).flatMap((l) => (Array.isArray(l) && typeof l[0] === "string" && typeof l[1] === "string" && l[1].trim() ? [[l[0].slice(0, 40), l[1].trim().slice(0, 300)] as [string, string]] : []));
  const num = (x: unknown) => (typeof x === "number" && Number.isInteger(x) && x > 0 && x < 100000 ? x : undefined);
  const out: Orig = { lines };
  for (const k of ["groups", "perGroup", "times", "samples"] as const) { const x = num(o[k]); if (x) out[k] = x; }
  return lines.length || out.groups || out.samples ? out : undefined;
}

/* ── 의뢰자 원안 읽기 (요청서 글 → 숫자) ────────────── */

/** "5군, 군당 8마리" → { groups: 5, perGroup: 8 } */
export function parseGroups(t: string): { groups?: number; perGroup?: number } {
  const g = t.match(/(\d{1,2})\s*군/);
  const p = t.match(/군당\s*(\d{1,3})/) ?? t.match(/(\d{1,3})\s*마리/);
  return { ...(g ? { groups: Number(g[1]) } : {}), ...(p ? { perGroup: Number(p[1]) } : {}) };
}
/** "0.5, 1, 2, 4, 8, 24h · 총 6회" → 6 */
export function parseTimes(t: string): number | undefined {
  const total = t.match(/총\s*(\d{1,2})\s*(회|시점)/);
  if (total) return Number(total[1]);
  const nums = t.replace(/총.*$/, "").match(/\d+(\.\d+)?/g);
  return nums && nums.length >= 2 ? nums.length : undefined;
}
/**
 * "0.5, 1, 2, 4, 8, 24h" → ["0.5시간", "1시간", …]. 단위는 뒤에 붙은 것이 앞의 숫자들에도 걸린다
 * ("5, 15, 30분, 1, 2, 4시간" → 5분·15분·30분·1시간·2시간·4시간). 단위가 하나도 없으면 시간. 2개 미만이면 빈 배열
 */
export function parseTimeList(t: string): string[] {
  const body = t.replace(/총.*$/, "").replace(/[·;]/g, ",");
  const toks = body.match(/\d+(\.\d+)?\s*(min|분|hr|h|시간|d|일)?/gi) ?? [];
  const unitOf = (u: string) => (/^(min|분)$/i.test(u) ? "분" : /^(d|일)$/i.test(u) ? "일" : "시간");
  const out: string[] = [];
  let pending: string[] = [];
  let last = "시간";
  for (const tok of toks.slice(0, 24)) {
    const m = tok.match(/^(\d+(?:\.\d+)?)\s*(\D*)$/);
    if (!m) continue;
    pending.push(m[1]);
    if (m[2]) { last = unitOf(m[2].trim()); out.push(...pending.map((x) => `${x}${last}`)); pending = []; }
  }
  out.push(...pending.map((x) => `${x}${last}`));
  return out.length >= 2 ? out : [];
}
/** "랫드 혈청, 40개" → 40. 단위가 없어도 숫자가 하나뿐이면 그 수 ("혈청 40" → 40) */
export function parseCount(t: string): number | undefined {
  const m = t.match(/(\d{1,5})\s*(개|건|검체|샘플|시료|마리)/);
  if (m) return Number(m[1]);
  const nums = t.match(/\d+(\.\d+)?/g) ?? [];
  return nums.length === 1 && /^\d{1,5}$/.test(nums[0]) && Number(nums[0]) > 0 ? Number(nums[0]) : undefined;
}
