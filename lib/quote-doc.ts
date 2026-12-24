/**
 * 견적서 생성 툴 (0036) — 견적서 한 부의 모양과 금액 계산.
 *
 * 금액 = 카탈로그 조건의 표준가 + 표준가 포함 범위와 달라진 곳의 추가 비용.
 * 추가 비용 단가는 기관이 시험마다 정한다 (cro_quote_rates). 견적서는 만들 때의 표준가·단가를 사본으로 담는다.
 * 그래서 카탈로그 단가를 바꿔도 이미 만든 견적서 금액은 그대로다.
 *
 * 이 파일은 DB·화면을 모른다. 편집 화면·PDF·엑셀이 같은 계산을 쓴다.
 */
import { anaDiff, anaRows, anaStd, anaTotal } from "./analysis";
import { bundleCut, cleanDocBundle, type DocBundle } from "./doc-bundle";
import type { CatalogRow, CondPrice } from "./catalog";
import {
  cleanKd, cleanOrig, COST_KEYS, kdExtra, EMPTY5, emptyOther, emptyPk, kindOfCategory, kindStdPrice, pdFrom, pdLanes, pdParts, pkAnimals, pkDraws, pkGroupAnimals, pkSamples, pkSampleText,
  type Kind, type KindDesign, type Orig, type PkDesign,
} from "./kind-design";
import { BUCKET_SHORT, cleanPriceSnap, pdBuckets, pdQuote, type PriceSnap } from "./pd-quote";
import { PK_ANIMAL_ITEMS } from "./rfq-schema";
import { adjustAmount, cleanRules, isEmptyRules, nonGlpDeduction, overDiscountLimit, roundWon, type QuoteRules } from "./quote-rules";

/* ── 추가 비용 단가 ─────────────────────────────────── */

/**
 * animal   본시험 동물 수 (마리). 군당 마릿수가 표준과 다르면 자동 계산
 * recovery 회복군 동물 (마리). 회복 동물이 표준과 다르면 자동 계산
 * group    투여군 (군). 군 수가 표준과 다르면 자동 계산. 단가는 표준 마릿수 기준 한 군 금액
 * draw     약동학 채혈 (마리·회). 채혈 시점·방식이 표준과 다르면 자동 계산. 동물·군 단가에는 표준 채혈이 들어 있다
 * qty      수량을 직접 적는 항목 (예: 조직병리검사 범위 확대 · 군, 채혈 시점 추가 · 시점)
 * flat     평가항목·옵션 추가 (견적서 평가항목에서 켜면 1회 더한다)
 */
export type RateKind = "animal" | "recovery" | "group" | "draw" | "qty" | "flat";
export type Rate = {
  id: string;
  kind: RateKind;
  /** 항목 이름 (카탈로그 화면) */
  label: string;
  /** 단위 (마리·군·시점·장기·시험) */
  unit: string;
  /** 추가 단가 (원) */
  add: number | null;
  /** 차감 단가 (원, 양수로 적는다). 비우면 추가 단가로 뺀다, 0이면 빼지 않는다 (2026-11-21 사용자 결정) */
  deduct: number | null;
  /** 견적서 표시명 */
  shown: string;
  /**
   * 대표가 아닌 동물종의 단가 (animal·recovery·group). 동물종 이름 → 추가·차감.
   * 칸을 비우면 위 대표 동물종 단가를 쓴다
   */
  bySpecies?: Record<string, { add: number | null; deduct: number | null }>;
};

export const RATE_KIND_LABEL: Record<RateKind, string> = {
  animal: "본시험 동물 수",
  recovery: "회복군 동물",
  group: "투여군",
  draw: "채혈",
  qty: "수량 항목",
  flat: "평가항목 추가",
};

/** 동물 시험의 기본 단가 줄 (금액은 비워 둔다. 기관이 정한다) */
export function defaultRates(hasGroups: boolean): Rate[] {
  if (!hasGroups) return [];
  return [
    { id: "animal", kind: "animal", label: "본시험 동물 수", unit: "마리", add: null, deduct: null, shown: "동물 수 추가 / 차감" },
    { id: "recovery", kind: "recovery", label: "회복군", unit: "마리", add: null, deduct: null, shown: "회복군 추가 / 제외" },
    { id: "group", kind: "group", label: "투여군", unit: "군", add: null, deduct: null, shown: "투여군 추가 / 제외" },
  ];
}

/** 약동학 시험의 변경 단가 줄 (금액은 비워 둔다). 검체는 시험 표준의 검체당 단가를 쓴다 */
export function pkDefaultRates(): Rate[] {
  return [
    { id: "animal", kind: "animal", label: "동물", unit: "마리", add: null, deduct: null, shown: "동물 수 추가 / 차감" },
    { id: "group", kind: "group", label: "투여군", unit: "군", add: null, deduct: null, shown: "투여군 추가 / 제외" },
    { id: "draw", kind: "draw", label: "채혈", unit: "마리·회", add: null, deduct: null, shown: "채혈 추가 / 차감" },
  ];
}

/** 약동학 단가 줄: 동물·군·채혈은 늘 보이고, 저장한 평가항목·수량 줄이 뒤에 붙는다 */
export const pkRates = (saved: readonly Rate[]): Rate[] => [...pkDefaultRates().map((r) => saved.find((x) => x.kind === r.kind) ?? r), ...saved.filter((r) => r.kind === "flat" || r.kind === "qty")];

const KINDS: RateKind[] = ["animal", "recovery", "group", "draw", "qty", "flat"];
const int = (v: unknown, max: number): number | null => {
  const n = typeof v === "number" ? v : typeof v === "string" && /^-?\d{1,13}$/.test(v.trim()) ? Number(v) : NaN;
  return Number.isFinite(n) && n >= 0 && n <= max ? Math.round(n) : null;
};
const text = (v: unknown, max: number): string => (typeof v === "string" ? v.trim().slice(0, max) : "");
const MAX_WON = 99_999_999_999;

/** 받은 단가 목록을 정리한다 (서버 저장·견적서 사본 공통). 자동 계산 줄(animal·recovery·group)은 하나씩만 둔다 */
export function cleanRates(raw: unknown): Rate[] {
  if (!Array.isArray(raw)) return [];
  const out: Rate[] = [];
  const seen = new Set<string>();
  for (const r of raw.slice(0, 40)) {
    if (!r || typeof r !== "object") continue;
    const o = r as Record<string, unknown>;
    const kind = KINDS.includes(o.kind as RateKind) ? (o.kind as RateKind) : null;
    if (!kind) continue;
    const auto = kind === "animal" || kind === "recovery" || kind === "group" || kind === "draw";
    const id = auto ? kind : text(o.id, 40) || `r${out.length + 1}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const label = text(o.label, 60) || RATE_KIND_LABEL[kind];
    const bySpecies: Record<string, { add: number | null; deduct: number | null }> = {};
    if (auto && o.bySpecies && typeof o.bySpecies === "object") {
      for (const [sp, v] of Object.entries(o.bySpecies as Record<string, unknown>).slice(0, 12)) {
        const name = text(sp, 60);
        if (!name || !v || typeof v !== "object") continue;
        const add = int((v as Record<string, unknown>).add, MAX_WON), deduct = int((v as Record<string, unknown>).deduct, MAX_WON);
        if (add != null || deduct != null) bySpecies[name] = { add, deduct };
      }
    }
    out.push({
      id, kind, label,
      unit: text(o.unit, 12) || (kind === "group" ? "군" : kind === "draw" ? "마리·회" : kind === "flat" ? "시험" : "마리"),
      add: int(o.add, MAX_WON),
      deduct: int(o.deduct, MAX_WON),
      shown: text(o.shown, 60) || label,
      ...(Object.keys(bySpecies).length ? { bySpecies } : {}),
    });
  }
  return out;
}

/** 이 동물종일 때의 단가. 동물종 칸이 비어 있으면 대표 동물종 단가 */
export function rateFor(r: Rate, species: string): Rate {
  const sp = species ? r.bySpecies?.[species] : undefined;
  if (!sp) return r;
  return { ...r, add: sp.add ?? r.add, deduct: sp.deduct ?? r.deduct };
}

/* ── 견적서 ─────────────────────────────────────────── */

export type DocGroup = { id: string; label: string; dose: string; m: number; f: number; rm: number; rf: number };
/** 평가항목. base 는 표준가에 포함, rateId 가 있으면 켤 때 그 단가를 더한다 */
export type DocEval = { name: string; on: boolean; base: boolean; rateId?: string };
export type PhaseKind = "run" | "recovery" | "report" | "point";
export type Phase = { id: string; name: string; start: number; weeks: number; kind: PhaseKind };
export type TestCond = { species: string; route: string; dosing: string; recovery: string; glp: string; guideline: string };

/** 본시험에 따라오는 줄 (lib/companions) */
export type TestRole = "recovery" | "tk" | "validation" | "formulation" | "drf";
/**
 * 견적서를 만들 때 남긴 확인할 곳 (lib/quote-checks). 금액이 없는 곳은 여기 적지 않고 그때그때 본다.
 * blank: 요청서 빈칸이라 기관 기준을 넣음 · diff: 요청이 기관 기준과 다르고 금액으로 옮기지 못함 · mixed: 본시험 표준가에 회복·TK가 섞여 있음
 */
export type Todo = { kind: "blank" | "diff" | "mixed"; key: string; label: string; asked: string; std: string; done?: boolean };

export type DocTest = {
  uid: string;
  role?: TestRole;
  /** 이 줄이 딸린 본시험 (uid) */
  partOf?: string;
  todos?: Todo[];
  itemKey: string;
  category: string;
  item: string;
  catalogId: string | null;
  /** 단추 요청의 회신 행 번호 (요청에서 만든 견적서) */
  rfqSeq?: number;
  title: string;
  subtitle: string;
  /** 표준가와 표준 설계 (카탈로그 사본). price 는 지금 cond 의 동물종·경로일 때 표준가 */
  std: {
    price: number | null; groups: DocGroup[]; cond: TestCond; evals: string[]; summary: string; choices?: Choices; kd?: KindDesign;
    /** 비GLP 표준가 (0055). 계산 규칙이 "별도 가격"일 때 비GLP 전환 금액을 여기서 정한다 */
    nonGlpPrice?: number | null;
  };
  /** 갈래 (2026-11-07). 없으면 대분류로 정한다 (testKind) */
  kind?: Kind;
  /** 갈래별 설계 (효력·약동학·개별 분석). std.kd 가 시험 목록 사본 */
  kd?: KindDesign;
  /** 의뢰자 원안 (받은 요청에서 만든 견적서) */
  orig?: Orig;
  /** 원안·표준과 다르게 설계한 이유 (의뢰자 비교 보고서에 보인다) */
  why?: string;
  /** 의뢰자에게 확인할 것 */
  asks?: string[];
  /** 효력 단가표 방식 (0047): 만들 때의 단가·관리비 % 사본. 있으면 금액을 단가표로 계산한다 (lib/pd-quote) */
  prices?: PriceSnap;
  cond: TestCond;
  groups: DocGroup[];
  evals: DocEval[];
  /** qty 단가 id → 수량 (음수면 차감) */
  qty: Record<string, number>;
  /** 직접 적는 금액 줄 */
  extras: { id: string; label: string; amount: number }[];
  rates: Rate[];
  description: string;
  /** 착수부터 이 시험이 끝날 때까지 (주) */
  weeks: number | null;
  /** 전체 일정에서 이 시험이 시작하는 주 (0부터) */
  startWeek: number;
  phases: Phase[];
};

/**
 * 시험 목록에서 이 시험에 체크한 동물종·경로와 조건별 표준가 (사본).
 * species[0]·routes[0] 이 대표(표준가 기준), repPrice 가 그 표준가.
 * 견적서에서 동물종·경로를 바꾸면 이 값으로 표준가를 다시 잡는다
 */
export type Choices = { species: string[]; routes: string[]; repPrice: number | null; prices: CondPrice[] };

/** guide: 5부 시험 안내 (2026-11-13, 없으면 켬) */
export type DocVisible = { perTest: boolean; adjust: boolean; formula: boolean; guide?: boolean };
export type DocTerms = { pay: string; extra: string; note: string };
/** layout: 이 견적서만 다른 판 (없으면 기관 기본 판, 2026-11-13) */
export type DocData = {
  tests: DocTest[]; visible: DocVisible; discount: number; terms: DocTerms; glp: string; layout?: QuoteLayout | null;
  /** 만들 때의 계산 규칙 사본 (0055). 없으면 규칙 없이 계산한다 (이전 견적서) */
  rules?: QuoteRules | null;
  /** 할인이 한도를 넘었을 때 적는 사유 (기관 내부. 의뢰자에게는 보이지 않는다) */
  discountReason?: string;
  /** 시험 묶음으로 만든 견적서의 묶음 금액 (0061). 할인에 더해진다 */
  bundle?: DocBundle | null;
};

export const EMPTY_TERMS: DocTerms = { pay: "", extra: "", note: "" };
export const DEFAULT_VISIBLE: DocVisible = { perTest: true, adjust: true, formula: false, guide: true };

/** 견적서 목록·편집 공통 머리 정보 (DB 열) */
export type DocHead = {
  id: string;
  docNo: string;
  title: string;
  client: string;
  substance: string;
  issuedOn: string;
  validUntil: string | null;
  inviteId: string | null;
  rfqNo: string | null;
  memo: string;
  updatedAt: string;
  /** 판 번호 (0056). 0 이나 없으면 처음 판, 1 부터 Rev.1 */
  rev?: number;
  /** 지금 판의 변경 사유 (0056). 비우지 않으면 거래 조건에 한 줄로 찍힌다 */
  revNote?: string;
};

let uidSeq = 0;
export const uid = (p = "x") => `${p}${Date.now().toString(36)}${(++uidSeq).toString(36)}`;

/** 군 수만으로 정한 기본 군 이름 (대조군 먼저) */
export function defaultGroupNames(nc: number, nt: number): string[] {
  const testNames = nt === 1 ? ["시험군"] : nt === 2 ? ["저용량군", "고용량군"] : nt === 3 ? ["저용량군", "중용량군", "고용량군"] : Array.from({ length: nt }, (_, i) => `시험군 ${i + 1}`);
  return [...Array.from({ length: nc }, (_, i) => (nc === 1 ? "대조군" : `대조군 ${i + 1}`)), ...testNames];
}

/**
 * 표준 군 구성 (대조군 + 시험군, 회복 동물은 대조군·최고용량군에. 0004 카탈로그 주석과 같은 규칙).
 * 기관이 독성 표준 설계(kd.tox)에 군 이름·용량·회복 여부를 적었으면 같은 번째 군에 그 값을 쓴다
 */
export function standardGroups(c: Pick<CatalogRow, "groups_ctrl" | "groups_test" | "per_sex" | "recovery_weeks" | "recovery_per_sex" | "kd">): DocGroup[] {
  const nc = c.groups_ctrl ?? 0;
  const nt = c.groups_test ?? 0;
  if (nc + nt === 0) return [];
  const per = c.per_sex ?? 0;
  const rec = c.recovery_weeks ? c.recovery_per_sex ?? 0 : 0;
  const names = defaultGroupNames(nc, nt);
  const mine = c.kd?.tox?.groups ?? [];
  return names.map((name, i) => {
    const g = mine[i];
    const withRec = rec > 0 && (g?.rec ?? (i === 0 || i === names.length - 1));
    const dose = g && (g.label || g.dose || g.rec != null) ? g.dose : i < nc ? "0" : "";
    return { id: `g${i + 1}`, label: `G${i + 1} ${g?.label || name}`, dose, m: per, f: per, rm: withRec ? rec : 0, rf: withRec ? rec : 0 };
  });
}

/** "13주, 1일 1회" · "28일" → 투여 주수 */
export function dosingWeeks(dosing: string | null | undefined): number | null {
  if (!dosing) return null;
  const w = dosing.match(/(\d{1,3})\s*주/);
  if (w) return Number(w[1]);
  const d = dosing.match(/(\d{1,3})\s*일(?!\s*\d*\s*회)/);
  if (d && Number(d[1]) > 1) return Math.max(1, Math.ceil(Number(d[1]) / 7));
  return null;
}

/** 시험 기본 일정 단계: 동물 시험은 순화 → 투여 → 회복 → 분석·보고서, 그 밖은 수행 한 줄 */
export function defaultPhases(weeks: number | null, dosing: string | null, recoveryWeeks: number | null, hasGroups: boolean): Phase[] {
  const total = Math.max(1, weeks ?? 1);
  if (!hasGroups) return [{ id: "p1", name: "수행", start: 0, weeks: total, kind: "run" }];
  const dose = Math.min(dosingWeeks(dosing) ?? Math.max(1, Math.round(total / 2)), Math.max(1, total - 1));
  const rec = Math.max(0, recoveryWeeks ?? 0);
  const out: Phase[] = [{ id: "p1", name: "순화", start: 0, weeks: 1, kind: "report" }, { id: "p2", name: `투여 ${dose}주`, start: 1, weeks: dose, kind: "run" }];
  let at = 1 + dose;
  if (rec) { out.push({ id: "p3", name: `회복 ${rec}주`, start: at, weeks: rec, kind: "recovery" }); at += rec; }
  out.push({ id: "p4", name: "분석 · 최종 보고서", start: at, weeks: Math.max(1, total - at), kind: "report" });
  return out;
}

// 시험 하나에 가능한 동물종·경로가 여럿이면 견적서에는 첫 번째(표준가 기준) 하나만 적는다
const condOfRow = (c: CatalogRow): TestCond => ({
  species: c.species[0] ?? "",
  route: c.route ?? "",
  dosing: c.dosing ?? "",
  recovery: c.recovery_weeks ? `${c.recovery_weeks}주` : "없음",
  glp: c.glp === "Non-GLP" ? "Non-GLP" : "GLP",
  guideline: c.method ?? "",
});

/** 카탈로그 조건 하나 + 그 시험의 단가 → 견적서의 새 시험 (표준 그대로) */
export function testFromCatalog(c: CatalogRow, rates: Rate[], full: CatalogRow = c): DocTest {
  const groups = standardGroups(c);
  // 카탈로그 "별도 옵션"(이름·금액)도 평가항목 추가로 쓴다. 같은 이름의 단가가 있으면 단가를 쓴다
  const flats = rates.filter((r) => r.kind === "flat");
  const optionRates: Rate[] = c.options
    .filter((o) => o.name && !flats.some((f) => f.label === o.name))
    .map((o, i) => ({ id: `opt${i + 1}`, kind: "flat", label: o.name, unit: "시험", add: o.amount, deduct: null, shown: `${o.name} 추가` }));
  const allRates = [...(rates.length ? rates : defaultRates(groups.length > 0)), ...optionRates];
  // 표준에 든 항목과 이름이 같은 평가항목 단가는 그 항목을 뺄 때 차감에 쓴다 (따로 "추가" 칩을 만들지 않는다)
  const flatAll = allRates.filter((r) => r.kind === "flat");
  const byName = (name: string) => flatAll.find((r) => r.label && r.label.trim() === name.trim());
  const evals: DocEval[] = [
    ...c.includes.map((name) => { const r = byName(name); return { name, on: true, base: true, ...(r ? { rateId: r.id } : {}) }; }),
    ...flatAll.filter((r) => !c.includes.some((n) => n.trim() === r.label.trim())).map((r) => ({ name: r.label, on: false, base: false, rateId: r.id })),
  ];
  const cond = condOfRow(c);
  const subtitle = [cond.species, cond.route, cond.glp].filter(Boolean).join(" · ");
  const weeks = c.weeks ?? c.last_weeks ?? null;
  const kind = kindOfRow(c);
  const kd = kdFromCatalog(kind, c);
  const stdPrice = kd ? kindStdPrice(kind, kd) ?? (kind === "pd" ? c.std_price ?? null : null) : c.std_price ?? null;
  return {
    uid: uid("t"),
    kind,
    ...(kd ? { kd: structuredClone(kd) } : {}),
    itemKey: c.item_key, category: c.category, item: c.item, catalogId: c.id,
    // 효력은 질환 영역보다 모델 이름이 시험을 가린다 ("대장염(DSS) 효력시험")
    title: kindOfCategory(c.category) === "pd" ? `${c.method || c.item} 효력시험` : c.dosing ? `${c.item} (${c.dosing})` : c.item,
    subtitle,
    std: { price: stdPrice, groups: groups.map((g) => ({ ...g })), cond: { ...cond }, evals: [...c.includes], summary: stdSummary(groups, c.recovery_weeks), ...choicesOf(full), ...(kd ? { kd } : {}), ...(c.std_price_nonglp != null ? { nonGlpPrice: c.std_price_nonglp } : {}) },
    // 효력은 군을 kd.pd.groups 로 센다. 독성 군 구성·단가는 쓰지 않는다
    cond, groups: kind === "pd" ? [] : groups, evals, qty: {}, extras: [], rates: kind === "tox" ? allRates : kind === "pk" ? pkRates(allRates) : allRates.filter((r) => r.kind === "flat" || r.kind === "qty" || (kind === "pd" && (r.kind === "group" || r.kind === "animal"))),
    description: c.note ?? "",
    weeks, startWeek: 0,
    phases: kind === "pd" && kd?.pd?.lanes.length ? kd.pd.lanes.map((l) => ({ id: l.id, name: l.name, start: l.start, weeks: l.weeks, kind: l.point ? "point" as const : "run" as const })) : defaultPhases(weeks, c.dosing, c.recovery_weeks, groups.length > 0),
  };
}

/**
 * 시험 목록 한 줄의 견적 갈래. 동물이 없는 약동학 시험(분석법 검증, CYP 억제, 검체 분석 등)은 군·채혈 설계가 없어
 * 개별 분석처럼 1식 금액이나 검체당 단가로 견적한다 (2026-12-22, 12-23)
 */
export function kindOfRow(c: Pick<CatalogRow, "category" | "item" | "kd">): Kind {
  const k = kindOfCategory(c.category);
  return k === "pk" && !c.kd?.pk && !PK_ANIMAL_ITEMS.includes(c.item) ? "other" : k;
}

/** 시험 목록 한 줄 → 갈래별 설계 사본. 독성은 없음 */
export function kdFromCatalog(kind: Kind, c: CatalogRow): KindDesign | undefined {
  if (kind === "pd") return { pd: c.kd?.pd ? structuredClone(c.kd.pd) : { ...pdFrom(c), lanes: pdLanes() } };
  if (kind === "pk") return { pk: c.kd?.pk ? structuredClone(c.kd.pk) : { ...emptyPk(), perSample: c.unit === "per_sample" ? c.std_price ?? c.price_min ?? null : null, animal: c.unit === "per_sample" ? null : c.std_price ?? c.price_min ?? null } };
  // 1식 금액은 검체당 칸이 아니라 고정 비용(접수) 칸에 둔다. 검체당 칸에 넣으면 검체 수 0 × 금액 = 0원이 된다 (2026-11-21 고침)
  if (kind === "other") {
    if (c.kd?.other) return { other: structuredClone(c.kd.other) };
    if (c.unit === "per_sample") return { other: emptyOther(c.std_price ?? c.price_min ?? null) };
    const lot = c.std_price ?? c.price_min ?? null;
    return { other: { ...emptyOther(lot == null ? null : 0), setup: lot } };
  }
  return undefined;
}

/** 시험의 갈래. 예전 견적서는 kind 가 없어 대분류로 정한다 */
export const testKind = (t: Pick<DocTest, "kind" | "category">): Kind => t.kind ?? kindOfCategory(t.category);

function choicesOf(c: CatalogRow): { choices?: Choices } {
  const routes = c.routes?.length ? c.routes : c.route ? [c.route] : [];
  if (c.species.length < 2 && routes.length < 2) return {};
  return { choices: { species: [...c.species], routes: [...routes], repPrice: c.std_price ?? null, prices: (c.cond_prices ?? []).map((p) => ({ ...p })) } };
}

/** 이 동물종·경로일 때 표준가. 대표 조건이면 대표 표준가, 하나만 다르면 그 조건 금액, 둘 다 다르거나 금액이 없으면 null */
export function priceForCond(ch: Choices, species: string, route: string): number | null {
  const sp0 = ch.species[0] ?? "", rt0 = ch.routes[0] ?? "";
  const onSp = !species || species === sp0, onRt = !route || route === rt0;
  if (onSp && onRt) return ch.repPrice;
  if (!onSp && !onRt) return null;
  const hit = ch.prices.find((p) => (onRt ? p.species === species && !p.route : p.route === route && !p.species));
  return hit ? hit.price : null;
}

/** 견적서에서 동물종·경로를 바꾼다. 표준가와 비교 기준도 그 조건으로 옮겨서, 달라진 금액은 표준가에 반영된다 */
export function switchCond(t: DocTest, p: { species?: string; route?: string }): DocTest {
  const ch = t.std.choices;
  if (!ch) return t;
  const species = p.species ?? t.cond.species, route = p.route ?? t.cond.route;
  const cond = { ...t.cond, species, route };
  const stdCond = { ...t.std.cond, species, route };
  const was = [t.cond.species, t.cond.route];
  const subtitle = t.subtitle.split(" · ").map((x) => (x === was[0] ? species : x === was[1] ? route : x)).join(" · ");
  return { ...t, cond, subtitle, std: { ...t.std, cond: stdCond, price: priceForCond(ch, species, route) } };
}

/** 카탈로그에 없는 시험 (직접 적는 시험) */
export function blankTest(name = "새 시험", kind: Kind = "tox"): DocTest {
  const cond: TestCond = { species: "", route: "", dosing: "", recovery: "없음", glp: "GLP", guideline: "" };
  return {
    uid: uid("t"), itemKey: "", category: "", item: name, catalogId: null, kind,
    // 시험 목록에 없는 효력·약동학·개별 분석 시험도 같은 칸으로 적는다 (숫자는 비워 둔다)
    ...(kind === "pd" ? { kd: { pd: { model: "", induction: "", groups: [], lanes: pdLanes(), endpoints: [], costs: { ...EMPTY5 }, perGroup: { ...EMPTY5 }, perAnimal: null } } } : {}),
    ...(kind === "pk" ? { kd: { pk: emptyPk() } } : {}),
    ...(kind === "other" ? { kd: { other: emptyOther() } } : {}),
    title: name, subtitle: "",
    std: { price: null, groups: [], cond: { ...cond }, evals: [], summary: "" },
    cond, groups: [], evals: [], qty: {}, extras: [], rates: [], description: "", weeks: null, startWeek: 0,
    phases: defaultPhases(null, null, null, false),
  };
}

function stdSummary(groups: DocGroup[], recoveryWeeks: number | null): string {
  if (!groups.length) return "";
  const per = groups[0].m;
  const rec = groups.filter((g) => g.rm + g.rf > 0).map((g) => g.label.split(" ")[0]);
  return [`${groups.length}군 · 군당 성별 ${per}마리`, recoveryWeeks && rec.length ? `회복 ${recoveryWeeks}주 · ${rec.join(", ")}` : ""].filter(Boolean).join(", ");
}

/* ── 금액 ───────────────────────────────────────────── */

export type Line = {
  /** 견적서에 보이는 이름 */
  label: string;
  /** 계산식 (금액 장부·"단가와 계산식"을 켰을 때) */
  formula: string;
  amount: number;
  /** nonglp: 계산 규칙의 비GLP 전환 (0055) */
  kind: RateKind | "extra" | "nonglp" | "sample";
  /** 변경 단가가 비어 있어 금액을 못 낸 줄 (0원이 아니라 미정). rateId 의 이 칸을 채우면 풀린다 */
  gap?: { rateId: string; side: "add" | "deduct"; unit: string };
  /** 견적서 "기관 표준에서 달라진 곳"의 항목 이름과 앞뒤 값 */
  item?: string; was?: string; now?: string;
};
/** 단가 칸이 비었으면 gap. 0을 적은 칸은 "추가 없음"이라 비지 않은 것으로 본다 */
const gapOf = (id: string, diff: number, r: Pick<Rate, "add" | "deduct" | "unit"> | undefined, unit: string): Pick<Line, "gap"> =>
  !diff || (r && (diff > 0 ? r.add : r.deduct ?? r.add) != null) ? {} : { gap: { rateId: id, side: "add", unit } };

/** 효력 단가표를 쓰지 않는 모델: 시험 표준에 군당·마리당 금액이 없으면 추가·차감 단가로 계산한다. 그 단가도 비었으면 gap (2026-12-23) */
function pdRateLines(t: DocTest): Line[] {
  const cur = t.kd?.pd, s = t.std.kd?.pd;
  if (!cur || !s?.groups.length || (cur.override && Object.keys(cur.override).length)) return [];
  const out: Line[] = [], per = s.groups[0].n, byId = new Map(s.groups.map((g) => [g.id, g]));
  const add = (kind: "group" | "animal", diff: number, name: string, unit: string, was: number) => {
    if (!diff) return;
    const found = t.rates.find((x) => x.kind === kind), r = found && rateFor(found, t.cond.species);
    out.push({ label: `${name} ${diff > 0 ? "추가" : "차감"} · ${Math.abs(diff)}${unit}`, formula: `${Math.abs(diff)}${unit} × ${fmt((diff > 0 ? r?.add : deductOf(r)) ?? 0)}`, amount: priced(diff, r), kind, item: name, was: `${was}${unit}`, now: `${was + diff}${unit}`, ...gapOf(kind, diff, r, unit) });
  };
  if (COST_KEYS.every((k) => s.perGroup[k] == null)) add("group", cur.groups.length - s.groups.length, "군", "군", s.groups.length);
  const expected = cur.groups.reduce((a, g) => a + (byId.get(g.id)?.n ?? per), 0);
  if (s.perAnimal == null) add("animal", cur.groups.reduce((a, g) => a + g.n, 0) - expected, "동물", "마리", expected);
  return out;
}

const n0 = (v: number) => (Number.isFinite(v) ? v : 0);
const fmt = (v: number) => v.toLocaleString("ko-KR");
/** 줄일 때 단가: 차감 칸이 비면 추가 단가와 같다. 0을 적었으면 빼지 않는다 */
export const deductOf = (r: Pick<Rate, "add" | "deduct"> | undefined): number => (r ? r.deduct ?? r.add ?? 0 : 0);
const priced = (diff: number, r: Rate | undefined) => (!r || !diff ? 0 : diff > 0 ? diff * (r.add ?? 0) : deductOf(r) ? diff * deductOf(r) : 0);

/** 본시험 동물 합계 */
export const mainAnimals = (gs: DocGroup[]) => gs.reduce((a, g) => a + n0(g.m) + n0(g.f), 0);
export const recoveryAnimals = (gs: DocGroup[]) => gs.reduce((a, g) => a + n0(g.rm) + n0(g.rf), 0);

/**
 * 평가항목 줄: 표준에 없는 항목을 넣으면 추가 단가, 표준에 든 항목을 빼면 차감 단가(비우면 추가 단가)로 뺀다 (2026-11-21).
 * 표준 항목의 단가는 이름이 같은 평가항목 단가에서 찾는다 (testFromCatalog 가 rateId 를 붙인다)
 */
function evalLines(t: DocTest): Line[] {
  const out: Line[] = [];
  for (const e of t.evals) {
    if (!e.rateId) continue;
    const r = t.rates.find((x) => x.id === e.rateId);
    if (!r) continue;
    if (e.on && !e.base) out.push({ label: r.shown || `${r.label} 추가`, formula: `1${r.unit} × ${fmt(r.add ?? 0)}`, amount: r.add ?? 0, kind: "flat", item: r.label || e.name, was: "미포함", now: "포함", ...gapOf(r.id, 1, r, r.unit) });
    else if (!e.on && e.base) {
      const d = deductOf(r);
      if (d) out.push({ label: `${r.label || e.name} 제외`, formula: `1${r.unit} × ${fmt(d)}`, amount: -d, kind: "flat", item: r.label || e.name, was: "포함", now: "제외" });
    }
  }
  return out;
}

/**
 * 시험 한 줄의 금액. 표준가 + 달라진 곳의 추가 비용.
 * - 투여군: 군 수 차이 × 투여군 단가 (단가는 표준 마릿수 한 군 금액)
 * - 동물 수: 실제 본시험 동물 − 표준 마릿수로 계산한 동물 (새 군은 표준 군당 마릿수로 본다)
 * - 회복군: 회복 동물 차이 (표준에 있던 군은 표준 회복 마릿수, 새 군은 0 기준)
 */
export type TestAmount = {
  base: number; lines: Line[]; total: number; changes: number;
  /** 조정률로 기준가에 녹인 금액과 % (기관 내부 메모용. 의뢰자 견적서에는 줄로 보이지 않는다) */
  adjust?: { pct: number; amount: number };
  /** 시험마다 절사했을 때 달라진 금액 */
  rounded?: number;
};

/**
 * 시험 한 줄의 금액. rules 가 있으면 계산 규칙(비GLP 전환 → 조정률 → 시험별 절사)까지 반영한다 (0055).
 * 규칙이 없거나 비어 있으면 규칙 전과 같다. 견적서 안에서는 꼭 data.rules 를 넘긴다
 */
export function testLines(t: DocTest, rules?: QuoteRules | null): TestAmount {
  const raw = rawTestLines(t);
  return !rules || isEmptyRules(rules) ? raw : withRules(t, raw, rules);
}

function withRules(t: DocTest, raw: TestAmount, rules: QuoteRules): TestAmount {
  const lines = [...raw.lines];
  let sub = raw.total;
  // 1) 비GLP 전환: 표준이 GLP 인 시험을 이 견적서에서 Non-GLP 로 바꿨을 때만
  if (t.cond.glp === "Non-GLP" && t.std.cond.glp !== "Non-GLP") {
    const d = nonGlpDeduction(rules, { subtotal: sub, base: raw.base, stdPrice: t.std.choices?.repPrice ?? t.std.price, nonGlpPrice: t.std.nonGlpPrice });
    if (d) { lines.push({ label: d.label, formula: d.formula, amount: -d.amount, kind: "nonglp" }); sub -= d.amount; }
  }
  // 2) 조정률: 줄을 만들지 않고 기준가에 녹인다 (효력은 0)
  const adjust = adjustAmount(rules, testKind(t), sub);
  let total = Math.max(0, sub + adjust.amount);
  // 3) 시험마다 절사
  let rounded = 0;
  if (rules.round.unit && rules.round.at === "test") { const r = roundWon(total, rules.round.unit, rules.round.mode); rounded = r - total; total = r; }
  const base = total - lines.reduce((a, l) => a + l.amount, 0);
  return { base, lines, total, changes: raw.changes, ...(adjust.amount ? { adjust } : {}), ...(rounded ? { rounded } : {}) };
}

function rawTestLines(t: DocTest): TestAmount {
  const k = testKind(t);
  if (k !== "tox" && t.kd) return kindLines(t, k);
  const base = t.std.price ?? 0;
  const lines: Line[] = [];
  const rate = (kind: RateKind) => { const r = t.rates.find((x) => x.kind === kind); return r && rateFor(r, t.cond.species); };
  const stdById = new Map(t.std.groups.map((g) => [g.id, g]));
  const perGroupStd = t.std.groups[0] ? t.std.groups[0].m + t.std.groups[0].f : 0;

  if (t.std.groups.length) {
    const dg = t.groups.length - t.std.groups.length;
    const rg = rate("group");
    if (dg !== 0) {
      const amt = priced(dg, rg);
      const unit = dg > 0 ? rg?.add : deductOf(rg);
      lines.push({ label: dg > 0 ? `투여군 추가 · ${dg}군` : `투여군 제외 · ${-dg}군`, formula: `${Math.abs(dg)}군 × ${fmt(unit ?? 0)}`, amount: amt, kind: "group", item: "투여군", was: `${t.std.groups.length}군`, now: `${t.groups.length}군`, ...gapOf("group", dg, rg, "군") });
    }

    const expected = t.groups.reduce((a, g) => { const s = stdById.get(g.id); return a + (s ? s.m + s.f : perGroupStd); }, 0);
    const da = mainAnimals(t.groups) - expected;
    if (da !== 0) {
      const ra = rate("animal");
      const unit = da > 0 ? ra?.add : deductOf(ra);
      // 모든 군이 같은 수만큼 바뀌었으면 "+2마리 × 2성 × 4군" 으로 보여 준다
      const per = t.groups.map((g) => { const s = stdById.get(g.id); return [g.m - (s ? s.m : perGroupStd / 2), g.f - (s ? s.f : perGroupStd / 2)]; });
      const flat = per.flat();
      const same = flat.length > 0 && flat.every((x) => x === flat[0]) && flat[0] !== 0;
      const how = same ? `${flat[0] > 0 ? "+" : ""}${flat[0]}마리 × 2성 × ${t.groups.length}군 = ` : "";
      lines.push({
        label: da > 0 ? `동물 수 추가 · ${same ? `군당 성별 ${Math.abs(flat[0])}마리` : `${da}마리`}` : `동물 수 차감 · ${same ? `군당 성별 ${Math.abs(flat[0])}마리` : `${-da}마리`}`,
        formula: `${how}${Math.abs(da)}마리 × ${fmt(unit ?? 0)}`,
        amount: priced(da, ra),
        kind: "animal", item: "본시험 동물", was: `${expected}마리`, now: `${expected + da}마리`,
        ...gapOf("animal", da, ra, "마리"),
      });
    }

    const recStd = t.groups.reduce((a, g) => { const s = stdById.get(g.id); return a + (s ? s.rm + s.rf : 0); }, 0);
    const dr = recoveryAnimals(t.groups) - recStd;
    if (dr !== 0) {
      const rr = rate("recovery");
      const unit = dr > 0 ? rr?.add : deductOf(rr);
      const changed = t.groups.filter((g) => { const s = stdById.get(g.id); return g.rm + g.rf !== (s ? s.rm + s.rf : 0); }).map((g) => g.label.split(" ")[0]);
      const who = changed.length && changed.length <= 3 ? `${changed.join(", ")} ` : "";
      lines.push({ label: dr > 0 ? `${who}회복군 추가 · ${dr}마리` : `${who}회복군 제외 · ${-dr}마리`, formula: `${Math.abs(dr)}마리 × ${fmt(unit ?? 0)}`, amount: priced(dr, rr), kind: "recovery", item: "회복군 동물", was: `${recStd}마리`, now: `${recStd + dr}마리`, ...gapOf("recovery", dr, rr, "마리") });
    }
  }

  for (const r of t.rates.filter((x) => x.kind === "qty")) {
    const q = Math.round(n0(t.qty[r.id] ?? 0));
    if (!q) continue;
    const unit = q > 0 ? r.add : deductOf(r);
    lines.push({ label: `${r.shown} · ${Math.abs(q)}${r.unit}`, formula: `${Math.abs(q)}${r.unit} × ${fmt(unit ?? 0)}`, amount: priced(q, r), kind: "qty", item: r.shown, was: "표준 범위", now: `${q > 0 ? "+" : "-"}${Math.abs(q)}${r.unit}`, ...gapOf(r.id, q, r, r.unit) });
  }
  lines.push(...evalLines(t));
  for (const x of t.extras) {
    if (!x.label && !x.amount) continue;
    lines.push({ label: x.label || "기타", formula: "직접 입력", amount: Math.round(n0(x.amount)), kind: "extra", item: x.label || "기타", was: "미포함", now: "포함" });
  }
  const total = Math.max(0, base + lines.reduce((a, l) => a + l.amount, 0));
  return { base, lines, total, changes: lines.length + condChanges(t).length };
}

/**
 * 효력·약동학·개별 분석의 금액. 표준가 자리(base)는 시험 목록 기준가, 줄은 달라진 곳.
 * - 효력: 비용 다섯 칸 기준가 합 + 칸마다 (군 수·동물 수 차이, 직접 고친 금액)
 * - 약동학: 동물 실험 + 보고서 + 검체 수 × 검체당 단가 + 분석법 개발
 * - 개별 분석: 접수 + 보고서 + 검체 수 × 검체당 단가
 */
function kindLines(t: DocTest, k: Kind): TestAmount {
  const lines: Line[] = [];
  let base = 0;
  const q = k === "pd" ? pdQuote(t) : null;
  if (q) {
    // 단가표 방식: 기준가 = 표준 설계의 견적 금액, 줄 = 묶음마다 달라진 금액 (관리비·이익을 묶음에 나눠 더한 값)
    base = q.std.total;
    for (const key of COST_KEYS) {
      const d = q.cur.buckets[key] - q.std.buckets[key];
      if (d) lines.push({ label: `${BUCKET_SHORT[key]} · 조정`, formula: `${fmt(q.std.buckets[key])} → ${fmt(q.cur.buckets[key])}`, amount: d, kind: "group", item: BUCKET_SHORT[key], was: `${fmt(q.std.buckets[key])}원`, now: `${fmt(q.cur.buckets[key])}원` });
    }
  } else if (k === "pd" && t.kd?.pd) {
    const parts = pdParts(t.kd.pd, t.std.kd?.pd);
    base = parts.reduce((a, p) => a + (p.base ?? 0), 0);
    for (const p of parts) {
      const d = p.amount - (p.base ?? 0);
      if (d) lines.push({ label: `${p.label} · ${p.adj || "조정"}`, formula: `${fmt(p.base ?? 0)} → ${fmt(p.amount)}`, amount: d, kind: "group", item: p.label, was: `${fmt(p.base ?? 0)}원`, now: `${fmt(p.amount)}원` });
    }
    lines.push(...pdRateLines(t));
  } else if (k === "pk" && t.kd?.pk) {
    // 기준가 = 동물 실험 + 보고서 + 표준 설계 검체 × 검체당 단가 (+ 표준이 분석법 개발이면 개발비).
    // 줄 = 표준 설계와 달라진 것만: 군, 군 안의 동물, 채혈 횟수는 변경 단가로, 검체는 검체당 단가로 (2026-12-23)
    const p = t.kd.pk, sp = t.std.kd?.pk;
    const ps = p.perSample ?? 0, n = pkSamples(p), sn = sp ? pkSamples(sp) : 0;
    const stdDev = sp?.method === "dev";
    base = (p.animal ?? 0) + (p.report ?? 0) + sn * ps + (stdDev ? p.dev ?? 0 : 0);
    if (sp?.groups.length && sn) lines.push(...pkChangeLines(t, p, sp));
    const d = n - sn;
    if (d) lines.push({ label: !sn ? `검체 분석 · ${n}검체` : d > 0 ? `검체 분석 추가 · ${d}검체` : `검체 분석 차감 · ${-d}검체`, formula: `${pkSampleText(p)}${sn ? `, 표준 ${sn}검체 → ${Math.abs(d)}검체` : ""} × ${fmt(ps)}`, amount: d * ps, kind: "sample", ...(sn ? { item: "검체 분석", was: `${sn}검체`, now: `${n}검체` } : {}) });
    const dev = p.method === "dev";
    if (dev !== stdDev) lines.push({ label: dev ? "분석법 개발" : "분석법 개발 제외", formula: `1회 × ${fmt(p.dev ?? 0)}`, amount: (dev ? 1 : -1) * (p.dev ?? 0), kind: "flat", item: "분석법", was: stdDev ? "개발 포함" : "보유 분석법", now: dev ? "개발 포함" : "보유 분석법" });
  } else if (k === "other" && t.kd?.other?.ana?.use) {
    // 기준가 = 기관 표준 구성(sheet.std)의 금액, 줄 = 표준 구성과 달라진 항목·수량 (2026-12-23). 표준 구성이 없으면 고른 항목 합계
    const { ana, n } = t.kd.other, std = anaStd(ana);
    base = std ? anaTotal(std.use, std.n) : anaTotal(ana, n);
    if (std) for (const d of anaDiff(ana, n, std)) lines.push({ label: `${d.label} · ${d.now}`, formula: `${d.was} → ${d.now}`, amount: d.amount, kind: "sample", item: d.label, was: d.was, now: d.now });
  } else if (k === "other" && t.kd?.other) {
    // 표준가 = 접수·보고 + 표준 검체 수 × 검체당 단가. 1식 금액은 접수 칸에 있다 (kdFromCatalog)
    const o = t.kd.other, sn = t.std.kd?.other?.n ?? 0, ps = o.perSample ?? 0;
    base = (o.setup ?? 0) + (o.report ?? 0) + sn * ps;
    const d = o.n - sn;
    if (d && ps) lines.push({ label: d > 0 ? `검체 분석 추가 · ${d}검체` : `검체 분석 차감 · ${-d}검체`, formula: `${o.n}검체, 표준 ${sn}검체 → ${Math.abs(d)}검체 × ${fmt(ps)}`, amount: d * ps, kind: "sample", ...(sn ? { item: "검체 분석", was: `${sn}검체`, now: `${o.n}검체` } : {}) });
  }
  lines.push(...evalLines(t));
  for (const x of t.extras) {
    if (!x.label && !x.amount) continue;
    lines.push({ label: x.label || "기타", formula: "직접 입력", amount: Math.round(n0(x.amount)), kind: "extra", item: x.label || "기타", was: "미포함", now: "포함" });
  }
  const total = Math.max(0, base + lines.reduce((a, l) => a + l.amount, 0));
  // 변경 수: 기관 표준과 달라진 줄 (검체 수 차이·분석법·추가 항목·직접 입력)
  const changes = lines.length;
  return { base, lines, total, changes };
}

/**
 * 약동학 설계가 표준과 달라진 줄. 군 단가는 표준 마릿수의 한 군, 동물 단가는 한 마리(둘 다 표준 채혈 포함),
 * 채혈 단가는 지금 동물을 표준 일정으로 채혈할 때와의 차이에만 쓴다. 그래서 같은 변경을 두 번 세지 않는다
 */
function pkChangeLines(t: DocTest, p: PkDesign, sp: PkDesign): Line[] {
  const out: Line[] = [];
  const rate = (kind: RateKind) => { const r = t.rates.find((x) => x.kind === kind); return r && rateFor(r, t.cond.species); };
  const push = (kind: "group" | "animal" | "draw", diff: number, names: [string, string], unit: string, item: string, was: number) => {
    if (!diff) return;
    const r = rate(kind);
    out.push({ label: `${diff > 0 ? names[0] : names[1]} · ${Math.abs(diff)}${unit}`, formula: `${Math.abs(diff)}${unit} × ${fmt((diff > 0 ? r?.add : deductOf(r)) ?? 0)}`, amount: priced(diff, r), kind, item, was: `${was}${unit}`, now: `${was + diff}${unit}`, ...gapOf(kind, diff, r, unit) });
  };
  const byId = new Map(sp.groups.map((g) => [g.id, g]));
  const heads = p.groups.map((g) => pkGroupAnimals(g.n, p));
  const expected = p.groups.reduce((a, g) => a + pkGroupAnimals(byId.get(g.id)?.n ?? sp.groups[0].n, sp), 0);
  push("group", p.groups.length - sp.groups.length, ["투여군 추가", "투여군 제외"], "군", "투여군", sp.groups.length);
  push("animal", heads.reduce((a, h) => a + h, 0) - expected, ["동물 수 추가", "동물 수 차감"], "마리", "동물", expected);
  push("draw", pkDraws(heads, p) - pkDraws(heads, sp), ["채혈 추가", "채혈 차감"], "회", "채혈", pkDraws(heads, sp));
  return out;
}

/** 견적서 "기관 표준에서 달라진 곳" 한 줄. amount 가 null 이면 금액이 따로 없는 조건 변경 */
export type DocChange = { item: string; was: string; now: string; amount: number | null; gap?: boolean; span: number };
const COND_NAME: Record<keyof TestCond, string> = { species: "실험동물", route: "투여 경로", dosing: "투여 기간", recovery: "회복 기간", glp: "시험 기준", guideline: "가이드라인" };
/** 네 갈래 모두 같은 표로 보이는 변경 목록. 효력 단가표 방식은 PdQuote 의 목록을 그대로 쓴다 */
export function docChanges(t: DocTest): DocChange[] {
  const q = testKind(t) === "pd" ? pdQuote(t) : null;
  if (q) return q.changes.map((c) => ({ item: c.item, was: c.before, now: c.after, amount: c.amount, span: c.span }));
  const conds = condChanges(t).filter((k) => k !== "guideline").map((k) => ({ item: COND_NAME[k], was: t.std.cond[k] || "없음", now: t.cond[k] || "없음", amount: null, span: 1 }));
  return [...conds, ...testLines(t).lines.filter((l) => l.kind !== "sample" || l.was).map((l) => ({ item: l.item ?? l.label, was: l.was ?? "", now: l.now ?? "", amount: l.amount, span: 1, ...(l.gap ? { gap: true } : {}) }))];
}

/** 확인할 곳에서 넣은 추가·차감 단가를 이 견적서의 사본에 적는다. 줄이 없으면 새로 만든다 (null 이면 비운다) */
export function setRateAdd(t: DocTest, rateId: string, unit: string, add: number | null): DocTest {
  const has = t.rates.some((r) => r.id === rateId);
  if (has) return { ...t, rates: t.rates.map((r) => (r.id === rateId ? { ...r, add } : r)) };
  const kind = (["animal", "recovery", "group", "draw"] as const).find((k) => k === rateId);
  const base = kind && [...defaultRates(true), ...pkDefaultRates()].find((r) => r.kind === kind);
  return base ? { ...t, rates: [...t.rates, { ...base, unit, add }] } : t;
}

/** 변경 단가가 없어 금액을 못 낸 줄 */
export const rateGaps = (t: DocTest): (Line & { gap: NonNullable<Line["gap"]> })[] => testLines(t).lines.filter((l): l is Line & { gap: NonNullable<Line["gap"]> } => !!l.gap);

/**
 * 견적서에 보일 금액 내역 (효력·약동학·개별 분석). 달라진 곳만이 아니라 칸 전체를 보여 준다.
 * 합계는 testLines(t).total 과 같다
 */
/** 검체 수가 기관 표준 설계와 다른가 (표준 설계가 없으면 변경 아님) */
function sampleChanged(t: DocTest, k: Kind): boolean {
  if (k === "pk" && t.kd?.pk && t.std.kd?.pk?.groups.length) return pkSamples(t.kd.pk) !== pkSamples(t.std.kd.pk);
  if (k === "other" && t.kd?.other && !t.kd.other.ana?.use && t.std.kd?.other?.n) return t.kd.other.n !== t.std.kd.other.n;
  return false;
}

export type KindRow = { label: string; note: string; amount: number; changed: boolean };
export function kindRows(t: DocTest, rules?: QuoteRules | null): KindRow[] | null {
  const k = testKind(t);
  if (k === "tox" || !t.kd) return null;
  const rows: KindRow[] = [];
  const q = k === "pd" ? pdQuote(t) : null;
  if (q && t.kd.pd) for (const b of pdBuckets(q, t.kd.pd)) rows.push({ label: b.label, note: b.note, amount: b.amount, changed: b.amount !== b.std });
  else if (k === "pd" && t.kd.pd) {
    for (const p of pdParts(t.kd.pd, t.std.kd?.pd)) rows.push({ label: p.label, note: p.adj, amount: p.amount, changed: p.changed });
    for (const l of pdRateLines(t)) rows.push({ label: l.label, note: l.formula, amount: l.amount, changed: true });
  }
  if (k === "pk" && t.kd.pk) {
    const p = t.kd.pk, n = pkSamples(p), sp = t.std.kd?.pk;
    // 군·동물·채혈 변경 금액은 동물 실험 칸에 녹이고, 무엇이 달라졌는지는 옆에 적는다
    const moved = rawTestLines(t).lines.filter((l) => l.kind === "group" || l.kind === "animal" || l.kind === "draw");
    const lump = (p.animal ?? 0) + moved.reduce((a, l) => a + l.amount, 0);
    rows.push({ label: "동물 실험 (투여·채혈)", note: [p.groups.length ? `${p.groups.length}군 · ${pkAnimals(p)}마리` : "", ...moved.map((l) => l.label)].filter(Boolean).join(", "), amount: Math.max(0, lump), changed: !!sp?.groups.length && moved.length > 0 });
    rows.push({ label: `검체 분석${p.matrix.length ? ` (${p.matrix.join("·")})` : ""}`, note: n ? `${n}검체 × ${fmt(p.perSample ?? 0)}` : "검체 수 미정", amount: n * (p.perSample ?? 0), changed: sampleChanged(t, k) });
    if (p.method === "dev") rows.push({ label: "분석법 개발", note: "의뢰자 분석법 없음", amount: p.dev ?? 0, changed: true });
    rows.push({ label: "PK 파라미터 분석·보고서", note: "", amount: p.report ?? 0, changed: false });
  }
  if (k === "other" && t.kd.other?.ana?.use) {
    for (const r of anaRows(t.kd.other.ana, t.kd.other.n)) rows.push({ ...r, changed: false });
  } else if (k === "other" && t.kd.other) {
    const o = t.kd.other;
    if (o.perSample !== 0 || o.n) rows.push({ label: "검체 분석", note: `${o.sample ? `${o.sample} · ` : ""}${o.n}검체 × ${fmt(o.perSample ?? 0)}`, amount: o.n * (o.perSample ?? 0), changed: sampleChanged(t, k) });
    if (o.setup != null) rows.push({ label: o.perSample === 0 ? "분석 (1식)" : "시료 접수·보관", note: "", amount: o.setup, changed: false });
    if (o.report != null) rows.push({ label: "결과 보고서", note: "", amount: o.report, changed: false });
  }
  const amt = testLines(t, rules);
  for (const l of amt.lines) if (l.kind === "flat" && !(k === "pk" && l.label.startsWith("분석법 개발")) || l.kind === "extra" || l.kind === "nonglp") rows.push({ label: l.label, note: l.kind === "nonglp" ? l.formula : "", amount: l.amount, changed: true });
  spreadAdjust(rows, amt.total);
  return rows.filter((r) => r.amount || r.label);
}

/**
 * 계산 규칙의 조정률·시험별 절사는 줄로 보이지 않는다 (0055). 칸 금액에 비례해 나눠 넣어 칸 합계가 testLines 합계와 같게 한다.
 * 비GLP 전환 줄은 건드리지 않는다. 나머지 원 단위는 가장 큰 칸이 받는다
 */
function spreadAdjust(rows: KindRow[], total: number): void {
  const diff = total - rows.reduce((a, r) => a + r.amount, 0);
  const own = rows.filter((r) => r.amount > 0 && !r.label.startsWith("비GLP 전환"));
  const base = own.reduce((a, r) => a + r.amount, 0);
  if (!diff || base <= 0) return;
  let left = diff;
  for (const r of own) { const d = Math.trunc((diff * r.amount) / base); r.amount += d; left -= d; }
  const big = own.reduce((a, r) => (r.amount > a.amount ? r : a), own[0]);
  big.amount += left;
}

/** 갈래별 한 줄 요약 (견적서 조건 칸): "5군, 40마리" · "48검체" */
export function kindSummary(t: DocTest): string {
  const k = testKind(t);
  if (k === "pd" && t.kd?.pd) return `${t.kd.pd.groups.length}군, ${t.kd.pd.groups.reduce((a, g) => a + g.n, 0)}마리`;
  if (k === "pk" && t.kd?.pk) { const n = pkSamples(t.kd.pk); return n ? `${t.kd.pk.groups.length}군 · ${t.kd.pk.times.length}시점 · ${n}검체` : ""; }
  if (k === "other" && t.kd?.other) return t.kd.other.n ? `${t.kd.other.n}검체` : "";
  return "";
}

/**
 * 회신 화면에 넘길 설계 설명 (design.extra). 의뢰자 비교 보고서에 기관 설명으로 나란히 보인다.
 * 효력은 비용 다섯 칸(cost_*)도 넘겨 회신의 비용 구분이 채워진다
 */
export function replyExtra(t: DocTest): Record<string, string | string[]> {
  const k = testKind(t);
  const out: Record<string, string | string[]> = {};
  // 이 시험 견적에 켠 평가·분석 항목 (비교표 시험별 포함 항목, D3). 회신 설계 칸이 받는 배열 한도 20개·80자
  const incl = testIncl(t);
  if (incl.length) out.incl = incl;
  if (t.why) out.exp_why = t.why.slice(0, 300);
  if (t.asks?.length) out.exp_asks = t.asks.join(" / ").slice(0, 300);
  Object.assign(out, kdExtra(k, t.kd, t.std.kd));
  if (k === "pd") {
    const opts = t.evals.filter((e) => e.on && !e.base).map((e) => e.name);
    if (opts.length) out.exp_options = opts.join(", ").slice(0, 300);
  }
  return out;
}

/** 견적서에서 켠 평가·분석 항목 이름 (기본 포함과 옵션 모두). 중복은 하나로 */
export function testIncl(t: DocTest): string[] {
  return [...new Set(t.evals.filter((e) => e.on && e.name.trim()).map((e) => e.name.trim().slice(0, 80)))].slice(0, 20);
}

/** 표준과 다른 시험 조건 칸 이름 */
export function condChanges(t: DocTest): (keyof TestCond)[] {
  return (Object.keys(t.cond) as (keyof TestCond)[]).filter((k) => (t.std.cond[k] ?? "") !== (t.cond[k] ?? "") && t.catalogId);
}

export type DocTotals = {
  tests: { uid: string; total: number }[]; sum: number; discount: number; supply: number; vat: number; grand: number;
  /** 합계에서 절사한 금액 (공급가액 − (합계 − 할인)). 0 이면 줄을 보이지 않는다 (0055) */
  rounding: number;
  /** 할인이 계산 규칙의 할인 한도를 넘었다 (막지 않는다. 편집 화면이 경고하고 사유를 받는다) */
  overLimit: boolean;
};

/**
 * 견적서 전체. 공급가액 = 시험 합계 − 할인 (± 합계 절사), 부가세 10% (원 미만 버림).
 * 계산 규칙은 견적서에 담긴 사본(d.rules)을 쓴다
 */
export function docTotals(d: DocData): DocTotals {
  const rules = d.rules ?? null;
  const tests = d.tests.map((t) => ({ uid: t.uid, total: testLines(t, rules).total }));
  const sum = tests.reduce((a, t) => a + t.total, 0);
  const discount = Math.min(sum, Math.max(0, Math.round(n0(d.discount))) + bundleCut(d.bundle, tests));
  let supply = sum - discount;
  let rounding = 0;
  if (rules?.round.unit && rules.round.at === "total") { const r = roundWon(supply, rules.round.unit, rules.round.mode); rounding = r - supply; supply = r; }
  const vat = Math.floor(supply / 10);
  return { tests, sum, discount, supply, vat, grand: supply + vat, rounding, overLimit: overDiscountLimit(rules, sum, discount) };
}

/** 전체 일정 길이 (주) */
export function scheduleWeeks(d: DocData): number {
  let max = 0;
  for (const t of d.tests) {
    // 효력은 시험 목록·견적서에 적은 기간(weeks) 하나만 쓴다 (주 단위 일정과 따로 놀지 않게)
    if (testKind(t) === "pd" && t.weeks) { max = Math.max(max, t.startWeek + t.weeks); continue; }
    for (const p of t.phases) max = Math.max(max, t.startWeek + p.start + (p.kind === "point" ? 1 : p.weeks));
  }
  return max;
}

/** 견적서 제목: "13주 반복투여 독성 외 3건" */
export function docTitle(d: DocData): string {
  if (!d.tests.length) return "견적서";
  const first = d.tests[0].title;
  return d.tests.length > 1 ? `${first} 외 ${d.tests.length - 1}건` : first;
}

/* ── 저장 값 정리 ───────────────────────────────────── */

const num = (v: unknown, min: number, max: number, dflt: number) => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : NaN;
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : dflt;
};
const PHASE_KINDS: PhaseKind[] = ["run", "recovery", "report", "point"];
const ROLES: TestRole[] = ["recovery", "tk", "validation", "formulation", "drf"];
function cleanTodos(v: unknown): { todos?: Todo[] } {
  if (!Array.isArray(v)) return {};
  const todos = v.slice(0, 20).flatMap((x): Todo[] => {
    if (!x || typeof x !== "object") return [];
    const o = x as Record<string, unknown>;
    const kind = o.kind === "blank" || o.kind === "diff" || o.kind === "mixed" ? o.kind : null;
    const key = text(o.key, 40);
    return kind && key ? [{ kind, key, label: text(o.label, 60), asked: text(o.asked, 120), std: text(o.std, 120), ...(o.done === true ? { done: true } : {}) }] : [];
  });
  return todos.length ? { todos } : {};
}
const KIND_IDS: Kind[] = ["tox", "pd", "pk", "other"];

function cleanCond(v: unknown): TestCond {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  return { species: text(o.species, 120), route: text(o.route, 60), dosing: text(o.dosing, 120), recovery: text(o.recovery, 40), glp: text(o.glp, 20), guideline: text(o.guideline, 160) };
}
function cleanGroups(v: unknown): DocGroup[] {
  if (!Array.isArray(v)) return [];
  return v.slice(0, 20).filter((g) => g && typeof g === "object").map((g, i) => {
    const o = g as Record<string, unknown>;
    return { id: text(o.id, 40) || `g${i + 1}`, label: text(o.label, 40), dose: text(o.dose, 40), m: num(o.m, 0, 999, 0), f: num(o.f, 0, 999, 0), rm: num(o.rm, 0, 999, 0), rf: num(o.rf, 0, 999, 0) };
  });
}

function cleanChoices(v: unknown): { choices?: Choices } {
  if (!v || typeof v !== "object") return {};
  const o = v as Record<string, unknown>;
  const list = (x: unknown) => (Array.isArray(x) ? x.filter((s): s is string => typeof s === "string").slice(0, 12).map((s) => s.slice(0, 60)) : []);
  const species = list(o.species), routes = list(o.routes);
  if (!species.length && !routes.length) return {};
  const prices: CondPrice[] = (Array.isArray(o.prices) ? o.prices : []).slice(0, 24).flatMap((p) => {
    if (!p || typeof p !== "object") return [];
    const x = p as Record<string, unknown>;
    const price = int(x.price, MAX_WON);
    if (price == null) return [];
    const sp = typeof x.species === "string" ? x.species.slice(0, 60) : "", rt = typeof x.route === "string" ? x.route.slice(0, 60) : "";
    return sp || rt ? [{ ...(sp ? { species: sp } : {}), ...(rt ? { route: rt } : {}), price }] : [];
  });
  return { choices: { species, routes, repPrice: int(o.repPrice, MAX_WON), prices } };
}

/** 편집 화면이 보낸 견적서 내용을 정리한다 (서버 저장 전). 잘못된 값은 버리거나 기본값으로 */
export function cleanDocData(raw: unknown): DocData {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const tests: DocTest[] = (Array.isArray(o.tests) ? o.tests : []).slice(0, 30).filter((t) => t && typeof t === "object").map((t) => {
    const x = t as Record<string, unknown>;
    const std = (x.std && typeof x.std === "object" ? x.std : {}) as Record<string, unknown>;
    const rates = cleanRates(x.rates);
    const qty: Record<string, number> = {};
    if (x.qty && typeof x.qty === "object") for (const [k, v] of Object.entries(x.qty as Record<string, unknown>)) if (rates.some((r) => r.id === k)) qty[k] = num(v, -999, 999, 0);
    return {
      uid: text(x.uid, 40) || uid("t"),
      itemKey: text(x.itemKey, 200), category: text(x.category, 80), item: text(x.item, 120),
      catalogId: typeof x.catalogId === "string" && /^[0-9a-f-]{36}$/.test(x.catalogId) ? x.catalogId : null,
      ...(typeof x.rfqSeq === "number" && Number.isInteger(x.rfqSeq) ? { rfqSeq: x.rfqSeq } : {}),
      ...(ROLES.includes(x.role as TestRole) ? { role: x.role as TestRole } : {}),
      ...(text(x.partOf, 40) ? { partOf: text(x.partOf, 40) } : {}),
      ...cleanTodos(x.todos),
      title: text(x.title, 160) || "시험", subtitle: text(x.subtitle, 160),
      std: {
        price: int(std.price, MAX_WON),
        groups: cleanGroups(std.groups),
        cond: cleanCond(std.cond),
        evals: Array.isArray(std.evals) ? std.evals.filter((e): e is string => typeof e === "string").slice(0, 40).map((e) => e.slice(0, 80)) : [],
        summary: text(std.summary, 200),
        ...cleanChoices(std.choices),
        ...(cleanKd(std.kd) ? { kd: cleanKd(std.kd) } : {}),
        ...(int(std.nonGlpPrice, MAX_WON) != null ? { nonGlpPrice: int(std.nonGlpPrice, MAX_WON) } : {}),
      },
      ...(KIND_IDS.includes(x.kind as Kind) ? { kind: x.kind as Kind } : {}),
      ...(cleanKd(x.kd) ? { kd: cleanKd(x.kd) } : {}),
      ...(cleanOrig(x.orig) ? { orig: cleanOrig(x.orig) } : {}),
      ...(cleanPriceSnap(x.prices) ? { prices: cleanPriceSnap(x.prices) } : {}),
      ...(text(x.why, 1000) ? { why: text(x.why, 1000) } : {}),
      ...(Array.isArray(x.asks) && x.asks.some((a) => typeof a === "string" && a.trim()) ? { asks: x.asks.filter((a): a is string => typeof a === "string" && !!a.trim()).slice(0, 10).map((a) => a.trim().slice(0, 200)) } : {}),
      cond: cleanCond(x.cond),
      groups: cleanGroups(x.groups),
      evals: (Array.isArray(x.evals) ? x.evals : []).slice(0, 40).filter((e) => e && typeof e === "object").map((e) => {
        const v = e as Record<string, unknown>;
        const rateId = typeof v.rateId === "string" && rates.some((r) => r.id === v.rateId) ? v.rateId : undefined;
        return { name: text(v.name, 80), on: v.on === true, base: v.base === true, ...(rateId ? { rateId } : {}) };
      }).filter((e) => e.name),
      qty,
      extras: (Array.isArray(x.extras) ? x.extras : []).slice(0, 20).filter((e) => e && typeof e === "object").map((e, i) => {
        const v = e as Record<string, unknown>;
        return { id: text(v.id, 40) || `e${i + 1}`, label: text(v.label, 80), amount: num(v.amount, -MAX_WON, MAX_WON, 0) };
      }),
      rates,
      description: text(x.description, 3000),
      weeks: x.weeks == null || x.weeks === "" ? null : num(x.weeks, 1, 520, 1),
      startWeek: num(x.startWeek, 0, 520, 0),
      phases: (Array.isArray(x.phases) ? x.phases : []).slice(0, 12).filter((p) => p && typeof p === "object").map((p, i) => {
        const v = p as Record<string, unknown>;
        return { id: text(v.id, 40) || `p${i + 1}`, name: text(v.name, 60) || "단계", start: num(v.start, 0, 520, 0), weeks: num(v.weeks, 1, 520, 1), kind: PHASE_KINDS.includes(v.kind as PhaseKind) ? (v.kind as PhaseKind) : "run" };
      }),
    };
  });
  const bundle = cleanDocBundle(o.bundle);
  const vis = (o.visible && typeof o.visible === "object" ? o.visible : {}) as Record<string, unknown>;
  const terms = (o.terms && typeof o.terms === "object" ? o.terms : {}) as Record<string, unknown>;
  return {
    tests,
    visible: { perTest: vis.perTest !== false, adjust: vis.adjust !== false, formula: vis.formula === true, guide: vis.guide !== false },
    discount: num(o.discount, 0, MAX_WON, 0),
    terms: { pay: text(terms.pay, 300), extra: text(terms.extra, 300), note: text(terms.note, 600) },
    glp: text(o.glp, 20),
    ...(isLayout(o.layout) ? { layout: o.layout } : {}),
    // 계산 규칙 사본 (0055). 없던 견적서는 규칙 없이 계산한다
    ...(o.rules && typeof o.rules === "object" ? { rules: cleanRules(o.rules) } : {}),
    ...(text(o.discountReason, 300) ? { discountReason: text(o.discountReason, 300) } : {}),
    ...(bundle ? { bundle } : {}),
  };
}

/** 견적번호 Q-YYMM-NNN (기관마다 그 달의 순번) */
export function nextDocNo(issuedOn: string, existing: string[]): string {
  const yymm = `${issuedOn.slice(2, 4)}${issuedOn.slice(5, 7)}`;
  const prefix = `Q-${yymm}-`;
  const max = existing.filter((n) => n.startsWith(prefix)).reduce((a, n) => Math.max(a, Number(n.slice(prefix.length)) || 0), 0);
  return `${prefix}${String(max + 1).padStart(3, "0")}`;
}

/** YYYY-MM-DD + n일 */
export function addDays(ymd: string, n: number): string {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/* ── 양식 ───────────────────────────────────────────── */

/** reg: 사업자 등록번호, ceo: 대표자 (2026-11-13, 없으면 표시하지 않는다) */
export type Supplier = { name: string; address: string; contact: string; person: string; email: string; reg?: string; ceo?: string };
/**
 * 견적서 판 (2026-11-13). 판마다 표지·견적서 머리·합계 자리·쪽 머리와 꼬리가 다르고,
 * 시험 상세(독성·효력·약동학·개별 분석)·일정표·시험 안내의 내용은 모든 판이 같다.
 */
export type QuoteLayout = "basic" | "summary" | "sentence" | "steps" | "side" | "sign";
export const LAYOUTS: { key: QuoteLayout; name: string }[] = [
  { key: "basic", name: "단추 기본" },
  { key: "summary", name: "요약 줄" },
  { key: "sentence", name: "한 줄 문장" },
  { key: "steps", name: "진행 안내" },
  { key: "side", name: "옆 띠" },
  { key: "sign", name: "확인란" },
];
export const isLayout = (v: unknown): v is QuoteLayout => typeof v === "string" && LAYOUTS.some((l) => l.key === v);
export const layoutName = (k: QuoteLayout | null | undefined) => LAYOUTS.find((l) => l.key === k)?.name ?? LAYOUTS[0].name;

export type QuoteStyle = {
  brandColor: string | null; logo: string | null; logoPos: "left" | "right"; supplier: Supplier; terms: DocTerms; layout?: QuoteLayout;
  /** 기관의 견적서 계산 규칙 (0055). 새 견적서가 사본으로 담는다 */
  rules?: QuoteRules;
};

/** 이 견적서에 쓰는 양식: 견적서에 판을 따로 골랐으면 그 판, 아니면 기관 기본 판 */
export function docStyle(style: QuoteStyle, d: Pick<DocData, "layout">): QuoteStyle {
  return d.layout && d.layout !== style.layout ? { ...style, layout: d.layout } : style;
}

/** 금액 한글 표기: 249656000 → "금 이억사천구백육십오만육천 원정" */
export function wonKorean(v: number): string {
  const n = Math.floor(Math.abs(v));
  if (n === 0) return "금 영 원정";
  const D = ["", "일", "이", "삼", "사", "오", "육", "칠", "팔", "구"], S = ["", "십", "백", "천"], B = ["", "만", "억", "조"];
  let out = "", k = 0, x = n;
  while (x > 0 && k < B.length) {
    const part = x % 10000;
    if (part) {
      let w = "";
      String(part).padStart(4, "0").split("").forEach((c, i) => { const d = Number(c); if (d) w += D[d] + S[3 - i]; });
      out = w + B[k] + out;
    }
    x = Math.floor(x / 10000); k++;
  }
  return `금 ${out} 원정`;
}
export const EMPTY_SUPPLIER: Supplier = { name: "", address: "", contact: "", person: "", email: "" };

/** 브랜드 색 위 글자색: 밝은 색이면 먹색, 어두운 색이면 종이색 (WCAG 상대 휘도) */
export function inkOn(hex: string | null | undefined): string {
  if (!hex || !/^#[0-9a-f]{6}$/i.test(hex)) return "#f4f4f0";
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  const L = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  // 종이색(#f4f4f0, L≈0.90)과 먹색(#1b1b19, L≈0.011) 중 대비가 큰 쪽
  return (0.9 + 0.05) / (L + 0.05) >= (L + 0.05) / (0.011 + 0.05) ? "#f4f4f0" : "#1b1b19";
}

/* ── 에이전트: 요청 금액 다시 계산 · 과거 견적 찾기 (2026-11-20) ── */

export type RequestPriceRow = {
  seq: number;
  name: string;
  kind: Kind | null;
  /** 견적서 툴 계산 금액 (부가세 별도). priced=false 면 null */
  amount: number | null;
  /** 기관 표준과 달라진 곳 수 */
  changes: number;
  priced: boolean;
  /** 금액을 내지 않은 까닭: 시험 목록에 맞는 조합 없음 · 표준가 없음(다른 동물종·경로 등) · 단가표에 없는 항목 · 요청 조건이 표준과 다름(독성) */
  why: "no_match" | "no_price" | "missing_item" | "check" | null;
  /** 요청 조건이 기관 표준과 다른 칸 (회복군 4주, TK 병행 등) */
  checks: string[];
};
export type RequestPrice = {
  rows: RequestPriceRow[];
  /** 금액을 낸 행만 더한 값 (부가세 별도, 할인 전) */
  sum: number;
  /** 모든 행에 금액이 있는가 */
  complete: boolean;
  source: "doc" | "catalog";
  doc: { id: string; docNo: string } | null;
};

/** 견적서 시험 → 요청 행별 금액 (순수 함수, 테스트 대상). 금액은 testLines 만 쓴다 */
export function priceOf(data: DocData, rows: { seq: number; name: string }[], checks?: ReadonlyMap<number, string[]>): Omit<RequestPrice, "source" | "doc"> {
  const out = rows.map((r): RequestPriceRow => {
    // 회복시험·TK처럼 본시험에 붙은 줄도 같은 요청 행이다. 한 줄이라도 금액이 없으면 행 금액을 내지 않는다
    const all = data.tests.filter((x) => x.rfqSeq === r.seq);
    const t = all.find((x) => !x.partOf) ?? all[0];
    if (!t || (!t.catalogId && testLines(t, data.rules).total <= 0)) return { seq: r.seq, name: r.name, kind: null, amount: null, changes: 0, priced: false, why: "no_match", checks: [] };
    const k = testKind(t);
    // 옮기지 못한 요청 조건이 남아 있으면 표준가를 그대로 쓰지 않는다
    const ck = k === "tox" ? (checks?.get(r.seq) ?? []) : [];
    const lines = all.map((x) => testLines(x, data.rules));
    const missing = all.some((x) => { const q = testKind(x) === "pd" ? pdQuote(x) : null; return !!q && q.cur.missing > 0; });
    const noPrice = all.some((x, i) => (testKind(x) === "tox" && !(x.std.price && x.std.price > 0)) || lines[i].total <= 0);
    const why = missing ? "missing_item" : noPrice ? "no_price" : ck.length ? "check" : null;
    return { seq: r.seq, name: r.name, kind: k, amount: why ? null : lines.reduce((a, l) => a + l.total, 0), changes: lines.reduce((a, l) => a + l.changes, 0), priced: !why, why, checks: ck };
  });
  return { rows: out, sum: out.reduce((a, r) => a + (r.amount ?? 0), 0), complete: out.length > 0 && out.every((r) => r.priced) };
}

export type DocHit = { id: string; docNo: string; title: string; client: string; substance: string; rfqNo: string | null; issuedOn: string; supply: number; tests: { name: string; total: number }[] };
type DocSearchRow = { id: string; doc_no: string; title: string; client: string; substance: string; rfq_no: string | null; issued_on: string; supply: number; data: unknown };

/** 우리 기관 견적서에서 찾기 (순수 함수, 테스트 대상). 낱말이 모두 제목·물질·시험 이름·조건에 있으면 맞다. 최근 발행 순 */
export function searchDocs(rows: DocSearchRow[], q: string, limit = 10): DocHit[] {
  const norm = (x: string) => x.toLowerCase().replace(/\s+/g, "");
  const words = q.split(/[\s,]+/).map(norm).filter((w) => w.length >= 1).slice(0, 6);
  const hits: DocHit[] = [];
  for (const r of [...rows].sort((a, b) => (a.issued_on < b.issued_on ? 1 : a.issued_on > b.issued_on ? -1 : 0))) {
    const data = cleanDocData(r.data);
    const hay = norm([r.title, r.substance, r.doc_no, r.rfq_no ?? "", ...data.tests.flatMap((t) => [t.title, t.item, t.category, t.cond.species, t.cond.route, t.cond.dosing])].join(" "));
    if (words.length && !words.every((w) => hay.includes(w))) continue;
    hits.push({
      id: r.id, docNo: r.doc_no, title: r.title, client: r.client, substance: r.substance, rfqNo: r.rfq_no, issuedOn: r.issued_on, supply: r.supply,
      tests: data.tests.slice(0, 8).map((t) => ({ name: t.title || t.item, total: testLines(t, data.rules).total })),
    });
    if (hits.length >= limit) break;
  }
  return hits;
}

/**
 * 견적서가 제출한 견적과 같은가 (순수 함수, 테스트 대상). 의뢰자에게 기관 견적서를 보일 때 쓴다.
 * 가능·조건부 가능 행마다 같은 행 번호의 시험이 있고 금액이 같으며, 요청 행이 아닌 시험·할인이 없을 때만 같다.
 * 다르면 견적서를 보이지 않는다 (비교표와 숫자가 어긋나지 않게)
 */
export function docMatchesQuote(data: DocData, items: { seq: number; avail: string | null; amount: number | string | null }[]): boolean {
  if (docTotals(data).discount > 0) return false;
  // 합계 절사(0055)도 할인처럼 행 금액과 견적서 합계를 어긋나게 한다
  if (docTotals(data).rounding !== 0) return false;
  const want = items.filter((i) => i.avail && i.avail !== "불가");
  const seqs = new Set(want.map((i) => i.seq));
  if (!want.length || data.tests.some((t) => t.rfqSeq == null || !seqs.has(t.rfqSeq))) return false;
  return want.every((i) => {
    const row = data.tests.filter((x) => x.rfqSeq === i.seq);
    const amount = i.amount == null || i.amount === "" ? NaN : Number(i.amount);
    return row.length > 0 && Number.isFinite(amount) && row.reduce((a, t) => a + testLines(t, data.rules).total, 0) === Math.round(amount);
  });
}

/**
 * 견적서의 시험을 회신 행으로 모은다. 본시험에 붙은 줄(회복시험·TK 등)은 그 행에 더한다.
 * 기간은 본시험 기간에 회복 기간을 더하고, 나머지 줄은 함께 진행하는 것으로 본다. totals 를 주면 그 금액을 쓴다 (할인을 나눈 값)
 */
export function replyLines(data: DocData, totals?: ReadonlyMap<string, number>): { seq: number; amount: number; weeks: number | null; extra: Record<string, string | string[]> }[] {
  const seqs = [...new Set(data.tests.flatMap((t) => (typeof t.rfqSeq === "number" ? [t.rfqSeq] : [])))];
  return seqs.map((seq) => {
    const row = data.tests.filter((t) => t.rfqSeq === seq);
    const parts = row.filter((t) => t.partOf);
    const main = row.filter((t) => !t.partOf);
    const own = Math.max(0, ...main.map((t) => t.weeks ?? 0));
    const rec = parts.filter((t) => t.role === "recovery").reduce((a, t) => a + (t.weeks ?? 0), 0);
    const other = Math.max(0, ...parts.filter((t) => t.role !== "recovery").map((t) => t.weeks ?? 0));
    const extra: Record<string, string | string[]> = Object.assign({}, ...main.map((t) => replyExtra(t)));
    const incl = [...new Set([...row.flatMap((t) => testIncl(t)), ...parts.map((t) => t.title.slice(0, 80))])].slice(0, 20);
    if (incl.length) extra.incl = incl;
    // 붙은 줄이 있는 행은 한 줄이라도 금액이 없으면 행 금액을 내지 않는다 (일부만 더한 값이 회신에 들어가지 않게)
    const open = parts.length > 0 && row.some((t) => testLines(t, data.rules).total <= 0);
    return { seq, amount: open ? 0 : row.reduce((a, t) => a + (totals?.get(t.uid) ?? testLines(t, data.rules).total), 0), weeks: Math.max(own ? own + rec : 0, other) || null, extra };
  });
}

/* ── 독성: 의뢰자 요청 조건 → 계산기 (2026-11-21) ───────────── */

/** 요청서의 포함 여부 칸 → 견적서 평가항목 이름 핵심어 · 회신 초안의 확인 칸 이름 (lib/catalog prefillRow) */
const TOX_YN: { id: string; key: string; check: string }[] = [
  { id: "tk", key: "TK", check: "TK 병행" },
  { id: "formulation", key: "조제물", check: "조제물분석" },
  { id: "histopath", key: "조직병리", check: "조직병리" },
  { id: "doseRange", key: "용량설정", check: "용량설정시험" },
];
const normName = (s: string) => s.toLowerCase().replace(/[\s()·,]/g, "");

/**
 * 독성 시험에 의뢰자 요청 조건을 옮긴다. 금액은 기관이 넣은 변경 단가(testLines)로 바뀐다.
 * - 회복시험: 표준에 회복군이 없으면 대조군·최고용량군에 넣는다(군당 성별 마릿수 = 기관 표준 회복 마릿수, 없으면 본시험의 절반). "없음"이면 뺀다
 * - TK·조제물분석·조직병리·용량설정시험: 포함이면 그 평가항목을 켜고, 미포함이면 끈다(표준가에 들어 있는 항목은 그대로)
 * - covered: 따로 한 줄로 붙인 조건 (lib/companions attachLines). 본시험 설계에는 넣지 않는다
 * applied: 계산기로 옮겨 금액까지 나온 조건 (회신 초안 확인 칸 이름과 같다). 단가가 없으면 옮기기만 하고 applied 에 넣지 않는다
 */
export function toxFromRequest(t: DocTest, get: (id: string) => string, stdRecoveryPerSex: number | null = null, covered: readonly string[] = []): { test: DocTest; applied: string[]; orig: Orig | undefined } {
  const applied: string[] = [];
  let groups = t.groups.map((g) => ({ ...g }));
  let cond = { ...t.cond };
  let phases = t.phases;
  const recRate = t.rates.find((r) => r.kind === "recovery");

  const rec = get("recovery");
  const w = parseInt(rec, 10);
  if (groups.length && rec === "없음" && groups.some((g) => g.rm + g.rf > 0)) {
    groups = groups.map((g) => ({ ...g, rm: 0, rf: 0 }));
    cond = { ...cond, recovery: "없음" };
    phases = defaultPhases(t.weeks, t.cond.dosing, null, true);
  } else if (groups.length && Number.isFinite(w) && w > 0 && !covered.includes(`회복군 ${rec}`)) {
    const had = groups.some((g) => g.rm + g.rf > 0);
    const stdW = parseInt(t.std.cond.recovery, 10);
    if (!had) {
      const per = stdRecoveryPerSex && stdRecoveryPerSex > 0 ? stdRecoveryPerSex : Math.max(1, Math.ceil((groups[0].m || groups[0].f) / 2));
      groups = groups.map((g, i) => (i === 0 || i === groups.length - 1 ? { ...g, rm: g.m ? per : 0, rf: g.f ? per : 0 } : g));
      if (recRate && recRate.add != null) applied.push(`회복군 ${rec}`);
    } else if (stdW === w) applied.push(`회복군 ${rec}`);
    cond = { ...cond, recovery: `${w}주` };
    phases = defaultPhases(t.weeks, t.cond.dosing, w, true);
  }

  const evals = t.evals.map((e) => ({ ...e }));
  for (const y of TOX_YN) {
    const v = covered.includes(y.check) ? "" : get(y.id);
    if (v !== "포함" && v !== "미포함") continue;
    const e = evals.find((x) => normName(x.name).includes(normName(y.key)));
    if (!e) continue;
    if (v === "포함") {
      if (!e.on) e.on = true;
      const r = e.rateId ? t.rates.find((x) => x.id === e.rateId) : undefined;
      if (e.base || (r && r.add != null)) applied.push(y.check);
    } else if (e.on && !e.base) e.on = false;
    else if (e.on && e.base && e.rateId) {
      // 표준에 든 항목을 의뢰자가 빼면, 차감 단가가 있을 때만 빼고 금액을 줄인다 (없으면 기관이 정하게 둔다)
      const r = t.rates.find((x) => x.id === e.rateId);
      if (r && deductOf(r)) e.on = false;
    }
  }

  const ln = (pairs: [string, string][]) => pairs.filter(([, v]) => v);
  const lines = ln([
    ["동물종", get("species")], ["시험법", get("method")], ["회복시험", rec],
    ["TK 병행", get("tk")], ["조제물분석", get("formulation")], ["조직병리", get("histopath")], ["용량설정시험", get("doseRange")],
    ["투여 간격", get("interval")], ["총 투여 횟수", get("doses")],
  ]);
  return { test: { ...t, groups, cond, phases, evals }, applied, orig: lines.length ? { lines } : undefined };
}
