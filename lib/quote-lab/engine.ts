/**
 * 견적서 테스트 모드 (재설계 2026-12-18): 요청서와 기관 기준으로 견적서 초안을 만들고 계산한다.
 * 화면과 저장에 묶이지 않은 순수 함수만 둔다. 같은 함수를 자동 확인(tests/quote-lab.test.ts)과 화면이 같이 쓴다.
 *
 * 원칙: 기관이 등록한 표준 시험이 유일한 기준이고, 견적서는 요청 조건으로 계산된 결과이며,
 * 사람은 달라진 곳(확인할 곳)만 처리한다.
 *
 * 계산 순서 (2026-12-10 확정): 표준가 → 디자인 변경 → 비GLP → 조정률 → 할인 → 절사 → VAT
 */

export type Glp = "GLP" | "Non-GLP";

/** 시험 조건. 요청서에서 null 은 "비어 있음" */
export type Cond = {
  species: string | null;
  route: string | null;
  glp: Glp | null;
  /** 회복 기간 (주). 0 은 회복군 없음 */
  recoveryWeeks: number | null;
};
export type CondKey = keyof Cond;
export const COND_LABEL: Record<CondKey, string> = { species: "동물종", route: "투여 경로", glp: "GLP 여부", recoveryWeeks: "회복 기간" };

/** 기관 시험 목록의 한 줄 (표준 시험) */
export type StdTest = {
  id: string;
  name: string;
  category: string;
  /** 요청서에 다르게 적힐 수 있는 이름 */
  aliases?: string[];
  /** 표준 조건. 회복 기간이 없는 시험은 recoveryWeeks null */
  cond: Cond;
  /** 표준가 (GLP 기준). null 은 금액이 아직 없음 */
  price: number | null;
  /** 비GLP 방식이 "별도 금액"일 때 쓰는 Non-GLP 금액 */
  nonGlpPrice?: number | null;
  /** 지난 견적 금액 (참고로만 보임) */
  last?: number | null;
};

export type NonGlpRule = { kind: "rate"; pct: number } | { kind: "deduct"; amount: number } | { kind: "price" };

/** 기관 계산 규칙. 규칙이 없는 칸은 null */
export type OrgRules = {
  nonGlp: NonGlpRule | null;
  /** 회복 기간 1주당 금액 (늘리면 더하고 줄이면 뺀다) */
  recoveryPerWeek: number | null;
  /** 기관 조정률 (%). 시험 금액 합에 곱한다 */
  adjustPct: number;
  /** 절사 단위 (원). 0 이면 절사 없음 */
  roundUnit: number;
  vat: { pct: number; mode: "separate" | "included" };
  /** 할인 한도 (%). null 이면 한도 없음 */
  discountLimitPct: number | null;
};

export type ReqTest = { name: string; cond: Cond };
/** 받은 요청 (또는 직접 만들기에서 넣은 내용) */
export type LabRequest = {
  id: string;
  client: string;
  product: string;
  receivedOn: string;
  tests: ReqTest[];
  /** TK 병행 요청 (반복투여에 붙는다) */
  tk?: boolean;
  /** 조제물분석 포함 요청 */
  formulation?: boolean;
};

/** 견적서 초안의 한 줄. 사람이 바꾼 값만 들고 있고, 금액은 evaluate 가 계산한다 */
export type DraftLine = {
  id: string;
  /** 요청서에 적힌 이름 (병행 줄은 null) */
  reqName: string | null;
  stdId: string | null;
  name: string;
  category: string;
  cond: Cond;
  /** 요청서에서 비어 있어 기준값으로 채운 칸 */
  blanks: CondKey[];
  /** 확인을 마친 빈 칸 */
  confirmed: CondKey[];
  /** 견적서에서 넣은 금액 (표준가가 없을 때) */
  entered: number | null;
  /** 넣은 금액을 표준가로도 저장 (기본 꺼짐) */
  saveStd: boolean;
  /** 시험 목록에 없던 시험을 목록에 더하기 */
  addToList: boolean;
  /** 규칙이 없는 조정에 넣은 금액 (adj key → 원) */
  manual: Partial<Record<AdjKey, number>>;
  /** 규칙이 없는 조정을 "기관 기준대로 견적"으로 처리한 것 */
  keepStd: AdjKey[];
  /** 병행으로 붙은 줄의 이유 */
  attachedBy: string | null;
};

export type Draft = { requestId: string; lines: DraftLine[]; discount: Discount; overLimitOk: boolean; memo: string[] };
export type Discount = { kind: "amount" | "pct"; value: number };

export type AdjKey = "recovery" | "nonGlp";
export type Adj = { key: AdjKey; label: string; amount: number | null; rule: boolean };

export type CheckKind = "price" | "diff" | "blank";
export const CHECK_KIND_LABEL: Record<CheckKind, string> = { price: "금액 없음", diff: "기준과 다른 조건", blank: "요청서에서 빈 조건" };
export type Check = { id: string; kind: CheckKind; lineId: string; key?: CondKey | AdjKey; title: string; detail: string };

export type LineEval = {
  line: DraftLine;
  std: StdTest | null;
  /** 1단계 표준가 (또는 넣은 금액) */
  base: number | null;
  baseFrom: "std" | "entered" | "none";
  adjs: Adj[];
  /** 줄 금액. 금액이 빈 곳이 있으면 null */
  total: number | null;
};

export type Step = { key: "base" | "design" | "nonGlp" | "adjust" | "discount" | "round" | "vat"; label: string; amount: number; note: string };
export type Totals = {
  /** 줄 금액 합 (표준가 + 디자인 변경 + 비GLP) */
  sum: number;
  adjust: number;
  discount: number;
  round: number;
  /** 공급가액 */
  supply: number;
  vat: number;
  /** 합계 (VAT 포함) */
  grand: number;
  steps: Step[];
  /** 할인 비율 (시험 금액 합 기준, %) */
  discountPct: number;
  overLimit: boolean;
};

export type Eval = { lines: LineEval[]; checks: Check[]; totals: Totals; blockers: string[]; ready: boolean };

/* ── 시험 찾기 ─────────────────────────────── */

const norm = (s: string) => s.toLowerCase().replace(/[\s()·\-_/]/g, "");

/** 요청서 시험 이름으로 기관 시험을 찾는다. 이름 또는 다른 이름이 같으면 연결 */
export function findStd(name: string, list: StdTest[]): StdTest | null {
  const n = norm(name);
  return list.find((s) => norm(s.name) === n || (s.aliases ?? []).some((a) => norm(a) === n)) ?? null;
}

const COND_KEYS: CondKey[] = ["species", "route", "glp", "recoveryWeeks"];

let seq = 0;
const lid = (p: string) => `${p}${++seq}`;

function blankLine(p: Partial<DraftLine> & Pick<DraftLine, "name" | "category" | "cond">): DraftLine {
  return { id: lid("l"), reqName: null, stdId: null, blanks: [], confirmed: [], entered: null, saveStd: false, addToList: false, manual: {}, keepStd: [], attachedBy: null, ...p };
}

/** 병행 항목 (C3, C4): 기관 시험 목록의 id */
export const COMPANION = { tk: "tk", validation: "validation", formulation: "formulation" } as const;

/** 요청서로 초안을 만든다 (A1, A2, A4, B1~B3, C3, C4) */
export function buildDraft(req: LabRequest, list: StdTest[]): Draft {
  seq = 0;
  const lines: DraftLine[] = [];
  for (const t of req.tests) {
    const std = findStd(t.name, list);
    const base = std?.cond ?? { species: null, route: null, glp: null, recoveryWeeks: null };
    const cond = { ...base } as Cond;
    const blanks: CondKey[] = [];
    for (const k of COND_KEYS) {
      const v = t.cond[k];
      if (v === null || v === undefined) {
        // 기준에 값이 있는 칸만 "비어 있어 기준값으로 채움"이 된다 (회복이 없는 시험의 회복 칸은 해당 없음)
        if (std && base[k] !== null) blanks.push(k);
      } else (cond as Record<CondKey, unknown>)[k] = v;
    }
    lines.push(blankLine({ reqName: t.name, stdId: std?.id ?? null, name: std?.name ?? t.name, category: std?.category ?? "목록에 없는 시험", cond, blanks }));
  }
  const has = (id: string) => lines.some((l) => l.stdId === id);
  const attach = (id: string, why: string) => {
    const s = list.find((x) => x.id === id);
    if (!s || has(id)) return;
    lines.push(blankLine({ stdId: s.id, name: s.name, category: s.category, cond: { ...s.cond }, attachedBy: why }));
  };
  if (req.tk) {
    const host = lines.find((l) => l.cond.recoveryWeeks !== null);
    attach(COMPANION.tk, host ? `${host.name}와 함께 (TK 병행)` : "TK 병행");
  }
  // TK 가 있으면 분석법 검증이 함께 붙는다 (C3)
  if (has(COMPANION.tk)) attach(COMPANION.validation, "TK에 함께 붙는 분석법 검증");
  if (req.formulation) attach(COMPANION.formulation, "조제물분석 포함 요청");
  return { requestId: req.id, lines, discount: { kind: "amount", value: 0 }, overLimitOk: false, memo: [] };
}

/* ── 계산 ─────────────────────────────── */

const won = (v: number) => Math.round(v);
export const fmt = (v: number | null | undefined) => (v === null || v === undefined ? "" : v.toLocaleString("ko-KR"));
export const fmtSigned = (v: number) => (v > 0 ? `+${fmt(v)}` : v < 0 ? `-${fmt(-v)}` : "0");

function lineEval(line: DraftLine, list: StdTest[], rules: OrgRules): LineEval {
  const std = line.stdId ? list.find((s) => s.id === line.stdId) ?? null : null;
  const base = line.entered ?? std?.price ?? null;
  const baseFrom: LineEval["baseFrom"] = line.entered !== null ? "entered" : std?.price != null ? "std" : "none";
  const adjs: Adj[] = [];

  // 2. 디자인 변경: 회복 기간
  const stdRec = std?.cond.recoveryWeeks ?? null;
  const rec = line.cond.recoveryWeeks;
  if (stdRec !== null && rec !== null && rec !== stdRec && !line.keepStd.includes("recovery")) {
    const diff = rec - stdRec;
    const label = rec === 0 ? "회복군 제외" : diff > 0 ? `회복 기간 ${diff}주 늘림` : `회복 기간 ${-diff}주 줄임`;
    if (rules.recoveryPerWeek !== null) adjs.push({ key: "recovery", label, amount: won(diff * rules.recoveryPerWeek), rule: true });
    else adjs.push({ key: "recovery", label, amount: line.manual.recovery ?? null, rule: false });
  }

  // 3. 비GLP: 표준가 + 디자인 변경에 적용
  if (line.cond.glp === "Non-GLP" && std?.cond.glp === "GLP" && !line.keepStd.includes("nonGlp")) {
    const r = rules.nonGlp;
    const design = adjs.reduce((a, x) => a + (x.amount ?? 0), 0);
    if (r?.kind === "rate") {
      const amt = base === null ? null : won(((base + design) * r.pct) / 100) - (base + design);
      adjs.push({ key: "nonGlp", label: `Non-GLP (표준가의 ${r.pct}%)`, amount: amt, rule: true });
    } else if (r?.kind === "deduct") {
      adjs.push({ key: "nonGlp", label: `Non-GLP (${fmt(r.amount)}원 차감)`, amount: -r.amount, rule: true });
    } else if (r?.kind === "price" && std?.nonGlpPrice != null) {
      adjs.push({ key: "nonGlp", label: "Non-GLP (별도 금액)", amount: base === null ? null : std.nonGlpPrice - base, rule: true });
    } else {
      adjs.push({ key: "nonGlp", label: "Non-GLP", amount: line.manual.nonGlp ?? null, rule: false });
    }
  }
  const total = base === null || adjs.some((a) => a.amount === null) ? null : base + adjs.reduce((a, x) => a + (x.amount as number), 0);
  return { line, std, base, baseFrom, adjs, total };
}

export function totals(lines: LineEval[], discount: Discount, rules: OrgRules): Totals {
  const baseSum = lines.reduce((a, l) => a + (l.base ?? 0), 0);
  const adjOf = (k: AdjKey) => lines.reduce((a, l) => a + l.adjs.filter((x) => x.key === k).reduce((b, x) => b + (x.amount ?? 0), 0), 0);
  const design = adjOf("recovery");
  const nonGlp = adjOf("nonGlp");
  const sum = baseSum + design + nonGlp;
  const adjust = won((sum * rules.adjustPct) / 100);
  const afterAdj = sum + adjust;
  const disc = discount.kind === "pct" ? won((afterAdj * discount.value) / 100) : won(discount.value);
  const afterDisc = afterAdj - disc;
  const round = rules.roundUnit > 0 && afterDisc > 0 ? -(afterDisc % rules.roundUnit) : 0;
  const supply = afterDisc + round;
  const vat = rules.vat.mode === "separate" ? won((supply * rules.vat.pct) / 100) : supply - won(supply / (1 + rules.vat.pct / 100));
  const grand = rules.vat.mode === "separate" ? supply + vat : supply;
  const discountPct = afterAdj > 0 ? (disc / afterAdj) * 100 : 0;
  const overLimit = rules.discountLimitPct !== null && discountPct > rules.discountLimitPct + 1e-9;
  const nonGlpNote = rules.nonGlp === null ? "규칙 없음" : rules.nonGlp.kind === "rate" ? `표준가의 ${rules.nonGlp.pct}%` : rules.nonGlp.kind === "deduct" ? `${fmt(rules.nonGlp.amount)}원 차감` : "별도 금액";
  const steps: Step[] = [
    { key: "base", label: "표준가", amount: baseSum, note: "시험 목록의 표준가와 이번에 넣은 금액" },
    { key: "design", label: "디자인 변경", amount: design, note: rules.recoveryPerWeek === null ? "회복 기간 규칙 없음, 넣은 금액" : `회복 기간 1주 ${fmt(rules.recoveryPerWeek)}원` },
    { key: "nonGlp", label: "Non-GLP", amount: nonGlp, note: nonGlpNote },
    { key: "adjust", label: "조정률", amount: adjust, note: rules.adjustPct ? `기관 조정률 ${rules.adjustPct}%` : "기관 조정률 없음" },
    { key: "discount", label: "할인", amount: -disc, note: rules.discountLimitPct === null ? "한도 없음" : `한도 ${rules.discountLimitPct}%` },
    { key: "round", label: "절사", amount: round, note: rules.roundUnit ? `${unitLabel(rules.roundUnit)} 단위` : "절사 없음" },
    { key: "vat", label: "VAT", amount: rules.vat.mode === "separate" ? vat : 0, note: rules.vat.mode === "separate" ? `${rules.vat.pct}%, 별도 표기` : `${rules.vat.pct}%, 금액에 포함` },
  ];
  return { sum, adjust, discount: disc, round, supply, vat, grand, steps, discountPct, overLimit };
}

export function unitLabel(u: number): string {
  if (u >= 100_000_000 && u % 100_000_000 === 0) return `${u / 100_000_000}억원`;
  if (u >= 10_000 && u % 10_000 === 0) return `${u / 10_000}만원`;
  return `${fmt(u)}원`;
}


/* 조사: 앞 말의 받침에 맞춰 "로/으로", "예요/이에요"를 붙인다. 영문과 숫자는 읽는 소리로 본다. */
const DIGIT_TAIL: Record<string, number> = { "0": 21, "1": 8, "2": 0, "3": 16, "4": 0, "5": 0, "6": 1, "7": 8, "8": 8, "9": 0 };
const LETTER_TAIL: Record<string, number> = { L: 8, M: 16, N: 4, R: 8 };
function tail(word: string): number {
  const c = word.trim().replace(/[)\]\s.]+$/, "").slice(-1);
  const code = c.charCodeAt(0);
  if (code >= 0xac00 && code <= 0xd7a3) return (code - 0xac00) % 28;
  if (c in DIGIT_TAIL) return DIGIT_TAIL[c];
  return LETTER_TAIL[c.toUpperCase()] ?? 0;
}
export function withRo(word: string): string {
  const t = tail(word);
  return `${word}${t === 0 || t === 8 ? "로" : "으로"}`;
}
export function withYeyo(word: string): string {
  return `${word}${tail(word) === 0 ? "예요" : "이에요"}`;
}

function condText(k: CondKey, v: Cond[CondKey]): string {
  if (v === null) return "없음";
  if (k === "recoveryWeeks") return v === 0 ? "회복군 없음" : `${v}주`;
  return String(v);
}

/** 초안을 계산하고 확인할 곳과 보내기 전에 막히는 이유를 모은다 */
export function evaluate(draft: Draft, list: StdTest[], rules: OrgRules): Eval {
  const lines = draft.lines.map((l) => lineEval(l, list, rules));
  const checks: Check[] = [];
  for (const e of lines) {
    const l = e.line;
    if (e.base === null) {
      checks.push({
        id: `${l.id}:price`, kind: "price", lineId: l.id, title: l.name,
        detail: e.std ? "시험 목록에 있지만 금액이 비어 있어요." : `시험 목록에 없는 시험이에요. 요청서에 적힌 이름 그대로예요.`,
      });
    }
    for (const a of e.adjs) {
      if (a.rule || a.amount !== null) continue;
      const k = a.key === "recovery" ? "recoveryWeeks" : "glp";
      const std = e.std?.cond[k] ?? null;
      checks.push({
        id: `${l.id}:${a.key}`, kind: "diff", lineId: l.id, key: a.key, title: `${l.name} · ${COND_LABEL[k]}`,
        detail: `기관 기준은 ${condText(k, std)}, 요청서는 ${condText(k, l.cond[k])}예요. 이 차이에 쓸 조정 규칙이 아직 없어요.`,
      });
    }
    for (const k of l.blanks) {
      if (l.confirmed.includes(k)) continue;
      checks.push({
        id: `${l.id}:blank:${k}`, kind: "blank", lineId: l.id, key: k, title: `${l.name} · ${COND_LABEL[k]}`,
        detail: `요청서에 적혀 있지 않아 기관 기준인 ${withRo(condText(k, l.cond[k]))} 넣어 두었어요.`,
      });
    }
  }
  const t = totals(lines, draft.discount, rules);
  const blockers: string[] = [];
  if (checks.length) blockers.push(`확인할 곳 ${checks.length}곳을 먼저 처리해 주세요.`);
  if (!lines.length) blockers.push("견적서에 시험이 없어요.");
  if (!checks.length && lines.length && t.supply <= 0) blockers.push("조정과 할인 때문에 공급가액이 0원 이하예요. 할인이나 조정 금액을 줄여 주세요.");
  return { lines, checks, totals: t, blockers, ready: blockers.length === 0 };
}

/** 견적서에 적히는 조건: "기관 기준대로 견적"을 고른 칸은 기준 값 */
export function shownCond(e: Pick<LineEval, "line" | "std">): Cond {
  const c = { ...e.line.cond };
  if (e.std && e.line.keepStd.includes("recovery")) c.recoveryWeeks = e.std.cond.recoveryWeeks;
  if (e.std && e.line.keepStd.includes("nonGlp")) c.glp = e.std.cond.glp;
  return c;
}

export function condLine(c: Cond): string {
  const parts = [c.species, c.route, c.glp].filter(Boolean) as string[];
  if (c.recoveryWeeks !== null) parts.push(c.recoveryWeeks === 0 ? "회복군 없음" : `회복 ${c.recoveryWeeks}주`);
  return parts.join(" · ");
}

/* ── 사람이 처리하는 일 (불변 갱신) ─────────────────────────────── */

const mapLine = (d: Draft, id: string, f: (l: DraftLine) => DraftLine): Draft => ({ ...d, lines: d.lines.map((l) => (l.id === id ? f(l) : l)) });

export const enterPrice = (d: Draft, id: string, amount: number | null) => mapLine(d, id, (l) => ({ ...l, entered: amount !== null && amount > 0 ? Math.round(amount) : null }));
export const setSaveStd = (d: Draft, id: string, on: boolean) => mapLine(d, id, (l) => ({ ...l, saveStd: on }));
export const setAddToList = (d: Draft, id: string, on: boolean) => mapLine(d, id, (l) => ({ ...l, addToList: on }));
export const setManual = (d: Draft, id: string, key: AdjKey, amount: number | null) =>
  mapLine(d, id, (l) => {
    const manual = { ...l.manual };
    if (amount === null || Number.isNaN(amount)) delete manual[key];
    else manual[key] = Math.round(amount);
    return { ...l, manual, keepStd: l.keepStd.filter((k) => k !== key) };
  });

/** 규칙이 없는 조정을 기관 기준대로 견적하고 의뢰자 메모를 남긴다 */
export function keepStandard(d: Draft, id: string, key: AdjKey, list: StdTest[]): Draft {
  const line = d.lines.find((l) => l.id === id);
  const std = line?.stdId ? list.find((s) => s.id === line.stdId) : null;
  if (!line || !std) return d;
  const k: CondKey = key === "recovery" ? "recoveryWeeks" : "glp";
  const memo = `${line.name}: 요청하신 ${condText(k, line.cond[k])} 대신 기관 기준 ${withRo(condText(k, std.cond[k]))} 견적했어요.`;
  const next = mapLine(d, id, (l) => {
    const manual = { ...l.manual };
    delete manual[key];
    return { ...l, manual, keepStd: l.keepStd.includes(key) ? l.keepStd : [...l.keepStd, key] };
  });
  return { ...next, memo: [...next.memo.filter((m) => !m.startsWith(`${line.name}:`)), memo] };
}

/** 빈 칸의 값을 고르고 확인을 마친다 */
export function confirmBlank<K extends CondKey>(d: Draft, id: string, key: K, value: Cond[K]): Draft {
  return mapLine(d, id, (l) => ({ ...l, cond: { ...l.cond, [key]: value }, confirmed: l.confirmed.includes(key) ? l.confirmed : [...l.confirmed, key] }));
}

export const setDiscount = (d: Draft, discount: Discount): Draft => ({ ...d, discount: { kind: discount.kind, value: Math.max(0, Number.isFinite(discount.value) ? discount.value : 0) }, overLimitOk: false });
export const allowOverLimit = (d: Draft, ok: boolean): Draft => ({ ...d, overLimitOk: ok });

/* ── 보내기와 기준 쌓기 ─────────────────────────────── */

/** 견적번호 Q-YYMM-NNN (기관마다 그 달의 순번). 수정 견적은 -2, -3 */
export function quoteNo(issuedOn: string, existing: string[]): string {
  const yymm = `${issuedOn.slice(2, 4)}${issuedOn.slice(5, 7)}`;
  const prefix = `Q-${yymm}-`;
  const max = existing.filter((n) => n.startsWith(prefix)).reduce((a, n) => Math.max(a, Number(n.slice(prefix.length, prefix.length + 3)) || 0), 0);
  return `${prefix}${String(max + 1).padStart(3, "0")}`;
}

/** 보내기 전에 한 번 더 묻는 것 (할인 한도) */
export function needsConfirm(e: Eval, d: Draft): string | null {
  return e.totals.overLimit && !d.overLimitOk ? "할인이 기관 한도를 넘어요. 이대로 보낼지 한 번 더 확인해 주세요." : null;
}

/**
 * 보낸 견적서에서 "표준가로 저장"을 고른 금액과 "시험 목록에 더하기"를 고른 시험을 기준에 반영한다 (G1, G2, B3).
 * 고르지 않은 금액은 이번 견적에만 쓰이고 기준은 그대로다.
 */
export function applySaves(list: StdTest[], d: Draft): { list: StdTest[]; saved: string[] } {
  const saved: string[] = [];
  let next = list.map((s) => ({ ...s }));
  for (const l of d.lines) {
    if (l.entered === null) continue;
    if (l.stdId && l.saveStd) {
      next = next.map((s) => (s.id === l.stdId ? { ...s, price: l.entered } : s));
      saved.push(l.name);
    } else if (!l.stdId && l.addToList) {
      next = [...next, { id: `new-${norm(l.name)}`, name: l.name, category: "새로 더한 시험", cond: { ...l.cond }, price: l.saveStd ? l.entered : null }];
      saved.push(l.name);
    }
  }
  return { list: next, saved };
}

/* ── 초안 저장 (F2) ─────────────────────────────── */

export function serializeDraft(d: Draft): string {
  return JSON.stringify(d);
}

/** 저장해 둔 초안을 읽는다. 모양이 맞지 않으면 null */
export function parseDraft(raw: string | null): Draft | null {
  if (!raw) return null;
  try {
    const o = JSON.parse(raw) as Draft;
    if (!o || typeof o.requestId !== "string" || !Array.isArray(o.lines) || !o.discount) return null;
    if (!o.lines.every((l) => typeof l.id === "string" && typeof l.name === "string" && l.cond && Array.isArray(l.blanks))) return null;
    return { requestId: o.requestId, lines: o.lines, discount: o.discount, overLimitOk: !!o.overLimitOk, memo: Array.isArray(o.memo) ? o.memo : [] };
  } catch {
    return null;
  }
}
