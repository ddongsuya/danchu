/**
 * 기관별 견적 설계도: 추가 규칙 (2026-12-12 사용자 결정).
 *
 * 기관마다 "어떤 조건이면 무엇을 더한다"는 습관이 다르다 (예: 반복투여 4주 이상이면 TK 병행).
 * 이 파일은 그 규칙의 모양과, 견적서의 시험 설계에 대입해 무엇을 더할지 고르는 계산만 담는다 (순수 함수).
 *
 * - 조건은 시험 설계로만 본다: 시험(항목 키·대분류·이름 일부), 투여 기간, 동물종, 경로, GLP 여부, 함께 든 시험.
 *   의뢰자 조건(물질 종류·개발 단계)은 다음 단계에서 요청서 항목과 이어 붙인다.
 * - 하는 일은 넷: 평가항목 추가, 다른 시험 추가, 비용 줄 추가, 회복시험 추가(별도 표준이라 견적서에 따로 한 줄).
 * - 상태가 "on"(기관이 확인함)인 규칙만 견적서에 쓴다. AI 가 만든 초안은 "draft" 로 들어와 기관이 확인해야 켜진다.
 * - mode "suggest" 는 견적서에 제안으로만 보이고 누르면 들어간다. "auto" 는 시험을 넣을 때 바로 들어간다.
 *   기본은 suggest: 틀린 규칙이 몰래 금액을 바꾸지 않게 (2026-12-12 결정).
 * - 이 규칙은 그 기관의 방식이다. 단추가 정해 주는 추천이 아니다. 기관 안에서만 쓰고 의뢰자에게 보이지 않는다.
 */
import { dosingWeeks, type DocTest } from "./quote-doc";

export type BpStatus = "draft" | "on" | "off";
export type BpMode = "suggest" | "auto";
export type BpOrigin = "manual" | "ai" | "learned";

/** 조건. 적은 것만 본다 (모두 맞아야 한다). 시험을 고르는 칸(items·category·match)이 하나도 없으면 규칙이 아니다 */
export type BpWhen = {
  /** 이 항목 키 가운데 하나 (예: "일반독성::반복투여 13주") */
  items?: string[];
  /** 대분류 (예: "일반독성") */
  category?: string;
  /** 시험 이름에 든 글자 (예: "반복투여") */
  match?: string;
  /** 투여 기간 (주). 투여 기간을 알 수 없는 시험(단회 등)은 기간 조건에 맞지 않는다 */
  minWeeks?: number;
  maxWeeks?: number;
  /** 이 동물종 가운데 하나 (견적서 시험 조건의 동물종) */
  species?: string[];
  /** 이 경로 가운데 하나 */
  routes?: string[];
  glp?: "GLP" | "Non-GLP";
  /** 견적서에 함께 들어 있어야 하는 항목 키 (모두) */
  together?: string[];
};

export type BpDo =
  | { type: "eval"; name: string; amount?: number | null }
  | { type: "test"; itemKey: string; before?: boolean }
  | { type: "line"; label: string; amount: number }
  | { type: "recovery"; groups: "ctrl_high" | "all"; perSex: number };

/** 근거: AI 가 과거 견적서에서 찾은 횟수 (예: 5건 중 4건). files 는 파일 이름만 */
export type BpEvidence = { seen: number; total: number; files?: string[]; note?: string };

export type BpRule = {
  id: string;
  when: BpWhen;
  do: BpDo[];
  mode: BpMode;
  status: BpStatus;
  origin: BpOrigin;
  evidence?: BpEvidence | null;
  note?: string;
  sort?: number;
  /** "그대로 두기"를 누를 때 센 맞는 견적 수 (0059). 맞는 견적이 USAGE.regrow 건 더 쌓일 때까지 다시 묻지 않는다 */
  usageAck?: { seen: number } | null;
};

/** 규칙 대입에 쓰는 견적서 시험의 부분 */
export type BpTest = Pick<DocTest, "uid" | "itemKey" | "category" | "item" | "evals" | "groups" | "extras"> & Pick<Partial<DocTest>, "role" | "partOf"> & {
  cond: Pick<DocTest["cond"], "species" | "route" | "dosing" | "glp">;
};

/** 규칙이 이 견적서에 하자는 일 하나 */
export type BpHit = {
  ruleId: string;
  /** 규칙을 일으킨 시험 */
  testUid: string;
  action: BpDo;
  mode: BpMode;
  /** 이미 들어 있으면 true (제안 칩을 띄우지 않는다) */
  done: boolean;
};

export const LIMITS = { rules: 200, list: 20, text: 80, note: 300, actions: 5, amount: 10_000_000_000, perSex: 50, weeks: 520 } as const;

const norm = (s: string) => s.replace(/\s+/g, "").toLowerCase();
const glpOf = (s: string): "GLP" | "Non-GLP" => (/non|비\s*glp/i.test(s) ? "Non-GLP" : "GLP");

/** 시험의 투여 주수: 시험 조건의 투여 기간, 없으면 시험 이름 (예: "반복투여 13주") */
export function testWeeks(t: Pick<BpTest, "item" | "cond">): number | null {
  return dosingWeeks(t.cond.dosing) ?? dosingWeeks(t.item);
}

/** 시험을 고르는 칸이 있는가 (없으면 모든 시험에 걸려서 규칙으로 받지 않는다) */
export function hasSubject(w: BpWhen): boolean {
  return !!(w.items?.length || w.category || w.match);
}

export function matches(w: BpWhen, t: BpTest, docKeys: ReadonlySet<string>): boolean {
  if (!hasSubject(w)) return false;
  if (w.items?.length && !w.items.includes(t.itemKey)) return false;
  if (w.category && w.category !== t.category) return false;
  if (w.match && !norm(t.item).includes(norm(w.match))) return false;
  if (w.minWeeks != null || w.maxWeeks != null) {
    const wk = testWeeks(t);
    if (wk == null) return false;
    if (w.minWeeks != null && wk < w.minWeeks) return false;
    if (w.maxWeeks != null && wk > w.maxWeeks) return false;
  }
  if (w.species?.length && !w.species.some((s) => norm(s) === norm(t.cond.species))) return false;
  if (w.routes?.length && !w.routes.some((r) => norm(r) === norm(t.cond.route))) return false;
  if (w.glp && w.glp !== glpOf(t.cond.glp)) return false;
  if (w.together?.length && !w.together.every((k) => docKeys.has(k))) return false;
  return true;
}

/** 회복군을 넣을 군 번호: 대조군·고용량군은 첫 군과 마지막 군 */
function recoveryTargets(t: BpTest, groups: "ctrl_high" | "all"): number[] {
  const n = t.groups.length;
  if (n === 0) return [];
  if (groups === "all") return t.groups.map((_, i) => i);
  return n === 1 ? [0] : [0, n - 1];
}

/** 이 시험에 이미 들어 있는가 */
export function isDone(a: BpDo, t: BpTest, docKeys: ReadonlySet<string>, tests: readonly BpTest[] = []): boolean {
  switch (a.type) {
    case "eval": return t.evals.some((e) => e.on && norm(e.name) === norm(a.name));
    case "test": return docKeys.has(a.itemKey);
    case "line": return t.extras.some((x) => norm(x.label) === norm(a.label));
    case "recovery": {
      // 회복시험은 별도 표준이라 본시험에 붙은 한 줄로 들어간다 (lib/companions)
      if (tests.some((x) => x.partOf === t.uid && x.role === "recovery")) return true;
      const idx = recoveryTargets(t, a.groups);
      return idx.length > 0 && idx.every((i) => t.groups[i].rm + t.groups[i].rf > 0);
    }
  }
}

/**
 * 견적서 시험들에 켜진 규칙을 대입한다. 규칙 순서(sort, 그다음 들어온 순서)를 지킨다.
 * 같은 규칙이 같은 시험에 두 번 걸리지 않고, "다른 시험 추가"는 여러 시험이 일으켜도 한 번만 낸다.
 * 회복군은 군이 없는 시험(in vitro 등)에는 내지 않는다.
 */
export function evaluate(rules: readonly BpRule[], tests: readonly BpTest[]): BpHit[] {
  const docKeys = new Set(tests.map((t) => t.itemKey));
  const on = rules.filter((r) => r.status === "on").map((r, i) => ({ r, i }))
    .sort((a, b) => (a.r.sort ?? 0) - (b.r.sort ?? 0) || a.i - b.i).map((x) => x.r);
  const hits: BpHit[] = [];
  const seenTest = new Set<string>();
  for (const r of on) {
    for (const t of tests) {
      if (!matches(r.when, t, docKeys)) continue;
      for (const a of r.do) {
        if (a.type === "recovery" && t.groups.length === 0) continue;
        if (a.type === "test") {
          if (a.itemKey === t.itemKey) continue;
          const k = `${r.id}|${a.itemKey}`;
          if (seenTest.has(k)) continue;
          seenTest.add(k);
        }
        hits.push({ ruleId: r.id, testUid: t.uid, action: a, mode: r.mode, done: isDone(a, t, docKeys, tests) });
      }
    }
  }
  return hits;
}

/**
 * 시험 하나에 규칙의 일을 넣는다 (평가항목·비용 줄). "다른 시험 추가"와 회복시험은 시험 표준에서 만들어야 해서
 * 여기서는 바꾸지 않는다 (견적서 편집기가 시험 목록 행으로 만든다). 이미 들어 있으면 그대로 돌려준다.
 * 평가항목에 금액이 있으면 평가항목과 같은 이름의 비용 줄을 함께 넣는다. 이미 단가(rateId)가 붙은 평가항목은 켜기만 한다.
 */
export function applyToTest<T extends BpTest>(t: T, a: BpDo, newId: () => string): T {
  switch (a.type) {
    case "eval": {
      const i = t.evals.findIndex((e) => norm(e.name) === norm(a.name));
      if (i >= 0) {
        if (t.evals[i].on) return t;
        return { ...t, evals: t.evals.map((e, j) => (j === i ? { ...e, on: true } : e)) };
      }
      const evals = [...t.evals, { name: a.name, on: true, base: false }];
      const amt = a.amount ?? 0;
      const extras = amt > 0 && !t.extras.some((x) => norm(x.label) === norm(a.name)) ? [...t.extras, { id: newId(), label: a.name, amount: amt }] : t.extras;
      return { ...t, evals, extras };
    }
    case "line":
      if (t.extras.some((x) => norm(x.label) === norm(a.label))) return t;
      return { ...t, extras: [...t.extras, { id: newId(), label: a.label, amount: a.amount }] };
    case "recovery":
    case "test":
      return t;
  }
}

const won = (n: number) => `${n < 0 ? "-" : ""}${Math.abs(n).toLocaleString("ko-KR")}원`;
const itemName = (key: string) => (key.includes("::") ? key.slice(key.indexOf("::") + 2) : key);

/** 조건을 한 줄로 (예: "반복투여 · 4주 이상 · 비글") */
export function describeWhen(w: BpWhen): string {
  const parts: string[] = [];
  if (w.items?.length) parts.push(w.items.map(itemName).join(", "));
  else if (w.match) parts.push(w.match);
  if (w.category && !w.items?.length) parts.push(w.category);
  if (w.minWeeks != null && w.maxWeeks != null) parts.push(w.minWeeks === w.maxWeeks ? `${w.minWeeks}주` : `${w.minWeeks}~${w.maxWeeks}주`);
  else if (w.minWeeks != null) parts.push(`${w.minWeeks}주 이상`);
  else if (w.maxWeeks != null) parts.push(`${w.maxWeeks}주 이하`);
  if (w.species?.length) parts.push(w.species.join(", "));
  if (w.routes?.length) parts.push(w.routes.join(", "));
  if (w.glp) parts.push(w.glp === "Non-GLP" ? "비GLP" : "GLP");
  if (w.together?.length) parts.push(`${w.together.map(itemName).join(", ")}와 함께`);
  return parts.join(" · ");
}

/** 하는 일을 한 줄로 (예: "평가항목 TK 병행 추가") */
export function describeDo(a: BpDo): string {
  switch (a.type) {
    case "eval": return `평가항목 ${a.name} 추가${a.amount ? ` (${won(a.amount)})` : ""}`;
    case "test": return `${itemName(a.itemKey)} ${a.before ? "앞 단계로 추가" : "함께 추가"}`;
    case "line": return `비용 줄 ${a.label} ${won(a.amount)}`;
    case "recovery": return `회복시험 추가 (${a.groups === "all" ? "모든 군" : "대조군·고용량군"} 성별 ${a.perSex}마리)`;
  }
}

/** 규칙 한 줄 (예: "반복투여 · 4주 이상이면 평가항목 TK 병행 추가 (제안)") */
export function describeRule(r: Pick<BpRule, "when" | "do" | "mode">): string {
  return `${describeWhen(r.when)}이면 ${r.do.map(describeDo).join(", ")} (${r.mode === "auto" ? "기본 포함" : "제안"})`;
}

// ───────────── 받은 값 다듬기 (화면·에이전트가 보낸 규칙) ─────────────

const str = (v: unknown, max: number = LIMITS.text): string | undefined => {
  if (typeof v !== "string") return undefined;
  const s = v.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max);
  return s || undefined;
};
const strs = (v: unknown): string[] | undefined => {
  if (!Array.isArray(v)) return undefined;
  const out = [...new Set(v.map((x) => str(x)).filter((x): x is string => !!x))].slice(0, LIMITS.list);
  return out.length ? out : undefined;
};
const int = (v: unknown, min: number, max: number): number | undefined => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
  if (!Number.isFinite(n)) return undefined;
  return Math.min(max, Math.max(min, Math.round(n)));
};

export function cleanWhen(v: unknown): BpWhen | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  const w: BpWhen = {};
  const items = strs(o.items); if (items) w.items = items;
  const category = str(o.category); if (category) w.category = category;
  const match = str(o.match); if (match) w.match = match;
  const minW = int(o.minWeeks, 0, LIMITS.weeks); if (minW != null) w.minWeeks = minW;
  const maxW = int(o.maxWeeks, 0, LIMITS.weeks); if (maxW != null) w.maxWeeks = maxW;
  if (w.minWeeks != null && w.maxWeeks != null && w.minWeeks > w.maxWeeks) return null;
  const species = strs(o.species); if (species) w.species = species;
  const routes = strs(o.routes); if (routes) w.routes = routes;
  if (o.glp === "GLP" || o.glp === "Non-GLP") w.glp = o.glp;
  const together = strs(o.together); if (together) w.together = together;
  return hasSubject(w) ? w : null;
}

export function cleanDo(v: unknown): BpDo | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  switch (o.type) {
    case "eval": {
      const name = str(o.name); if (!name) return null;
      const amount = int(o.amount, 0, LIMITS.amount);
      return amount ? { type: "eval", name, amount } : { type: "eval", name };
    }
    case "test": {
      const itemKey = str(o.itemKey, 200); if (!itemKey) return null;
      return o.before === true ? { type: "test", itemKey, before: true } : { type: "test", itemKey };
    }
    case "line": {
      const label = str(o.label); const amount = int(o.amount, -LIMITS.amount, LIMITS.amount);
      if (!label || !amount) return null;
      return { type: "line", label, amount };
    }
    case "recovery": {
      const perSex = int(o.perSex, 1, LIMITS.perSex); if (!perSex) return null;
      return { type: "recovery", groups: o.groups === "all" ? "all" : "ctrl_high", perSex };
    }
    default: return null;
  }
}

export function cleanEvidence(v: unknown): BpEvidence | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  const total = int(o.total, 0, 10_000); const seen = int(o.seen, 0, 10_000);
  if (total == null || seen == null || seen > total) return null;
  const e: BpEvidence = { seen, total };
  const files = strs(o.files); if (files) e.files = files;
  const note = str(o.note, LIMITS.note); if (note) e.note = note;
  return e;
}

/**
 * 초안 확인 (견적 설계도 3단계). "맞아요"나 "고치기"로 넣은 초안은 켜진 채로 들어가고,
 * 견적서에서는 칩으로만 보이도록 제안으로 둔다. 기본 포함은 기관이 규칙에서 따로 바꾼다
 */
export function acceptDraft(r: BpRule): BpRule {
  return { ...r, status: "on", mode: "suggest" };
}

/** 근거 한 줄: "과거 견적서 5건 중 4건". 근거가 없으면 빈 문자열 */
export function evidenceLabel(e: BpEvidence | null | undefined): string {
  return e ? `과거 견적서 ${e.total}건 중 ${e.seen}건` : "";
}

/** 받은 규칙을 다듬는다. 조건이나 하는 일이 없으면 null. id 는 그대로 받고 DB 가 기관 것인지 확인한다 */
export function cleanRule(v: unknown): Omit<BpRule, "id"> & { id?: string } | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  const when = cleanWhen(o.when);
  const acts = Array.isArray(o.do) ? o.do.map(cleanDo).filter((x): x is BpDo => !!x).slice(0, LIMITS.actions) : [];
  if (!when || acts.length === 0) return null;
  const id = typeof o.id === "string" && /^[0-9a-f-]{36}$/i.test(o.id) ? o.id : undefined;
  return {
    ...(id ? { id } : {}),
    when,
    do: acts,
    mode: o.mode === "auto" ? "auto" : "suggest",
    status: o.status === "on" || o.status === "off" ? o.status : "draft",
    origin: o.origin === "ai" || o.origin === "learned" ? o.origin : "manual",
    evidence: cleanEvidence(o.evidence),
    note: str(o.note, LIMITS.note) ?? "",
    sort: int(o.sort, 0, 10_000) ?? 0,
  };
}

// ───────────── 견적서 편집기에서 쓰는 것 ─────────────

/** 견적서 시험 카드의 제안 칩 글자 (예: "TK 병행 추가", "용량결정(DRF) 4주 앞에 추가") */
export function hitLabel(a: BpDo): string {
  switch (a.type) {
    case "eval": return `${a.name} 추가${a.amount ? ` (${won(a.amount)})` : ""}`;
    case "test": return `${itemName(a.itemKey)} ${a.before ? "앞에" : "함께"} 추가`;
    case "line": return `${a.label} ${won(a.amount)} 넣기`;
    case "recovery": return `회복시험 추가 (${a.groups === "all" ? "모든 군" : "대조군·고용량군"} 성별 ${a.perSex}마리)`;
  }
}

/** 견적서에 시험 줄이 늘어나는 일인가. 기본 포함이어도 칩으로만 보인다 */
const addsLine = (a: BpDo) => a.type === "test" || a.type === "recovery";

/** 칩을 구분하는 열쇠 (넘기기를 기억할 때) */
export const hitKey = (h: BpHit) => `${h.ruleId}|${h.testUid}|${JSON.stringify(h.action)}`;

/**
 * 시험을 견적서에 넣을 때 "기본 포함" 규칙을 바로 대입한다 (평가항목·비용 줄).
 * "다른 시험 추가"와 회복시험은 기본 포함이어도 칩으로만 보여 준다: 시험이 몰래 늘지 않게.
 */
export function withAuto<T extends BpTest>(rules: readonly BpRule[], others: readonly BpTest[], t: T, newId: () => string): T {
  let out = t;
  for (const h of evaluate(rules, [...others, t])) {
    if (h.testUid !== t.uid || h.mode !== "auto" || h.done || addsLine(h.action)) continue;
    out = applyToTest(out, h.action, newId);
  }
  return out;
}

/**
 * 요청서로 견적서를 만들 때, 시험마다 차례로 "기본 포함" 규칙을 넣는다 (웹 편집기에서 시험을 하나씩 넣을 때와 같은 결과).
 * "다른 시험 추가"는 넣지 않고 칩으로 남는다. 넣은 것을 시험 이름과 함께 돌려준다
 */
export function applyAutoRules<T extends BpTest & { title?: string }>(rules: readonly BpRule[], data: { tests: T[] }, newId: () => string = autoId): { test: string; label: string }[] {
  const applied: { test: string; label: string }[] = [];
  const done: T[] = [];
  for (const t of data.tests) {
    const hits = evaluate(rules, [...done, t]).filter((h) => h.testUid === t.uid && h.mode === "auto" && !h.done && !addsLine(h.action));
    let out = t;
    for (const h of hits) {
      const next = applyToTest(out, h.action, newId);
      if (next !== out) applied.push({ test: t.title || t.item, label: hitLabel(h.action) });
      out = next;
    }
    done.push(out);
  }
  data.tests.splice(0, data.tests.length, ...done);
  return applied;
}
let autoSeq = 0;
const autoId = () => `r${Date.now().toString(36)}${(++autoSeq).toString(36)}`;

/** 아직 넣지 않은 규칙 칩 (제안 규칙, 그리고 기본 포함이어도 "다른 시험 추가") */
export function pendingChips<T extends BpTest & { title?: string }>(rules: readonly BpRule[], tests: readonly T[]): { test: string; label: string }[] {
  const name = new Map(tests.map((t) => [t.uid, t.title || t.item]));
  return evaluate(rules, tests)
    .filter((h) => !h.done && (h.mode === "suggest" || addsLine(h.action)))
    .map((h) => ({ test: name.get(h.testUid) ?? "", label: hitLabel(h.action) }));
}

/** 규칙 화면의 고를 거리: 시험 목록에서 쓰는 시험·동물종·경로, 그리고 이미 규칙에 적힌 값 */
export function bpOptions(rows: { item_key: string; category: string; item: string; available: boolean; species: string[]; routes: string[] }[], rules: BpRule[] = []): { items: { key: string; category: string; item: string }[]; species: string[]; routes: string[] } {
  const items = new Map<string, { key: string; category: string; item: string }>();
  const species = new Set<string>();
  const routes = new Set<string>();
  for (const r of rows) {
    if (!r.available) continue;
    if (!items.has(r.item_key)) items.set(r.item_key, { key: r.item_key, category: r.category, item: r.item });
    r.species.forEach((v) => species.add(v));
    r.routes.forEach((v) => routes.add(v));
  }
  const keep = (key: string) => {
    if (items.has(key)) return;
    const [category, ...rest] = key.split("::");
    items.set(key, { key, category, item: rest.join("::") || category });
  };
  for (const r of rules) {
    r.when.species?.forEach((v) => species.add(v));
    r.when.routes?.forEach((v) => routes.add(v));
    // 시험 목록에서 빠진 시험도 규칙에 적혀 있으면 고를 수 있게 둔다
    r.when.items?.forEach(keep);
    r.when.together?.forEach(keep);
    r.do.forEach((a) => a.type === "test" && keep(a.itemKey));
  }
  return { items: [...items.values()], species: [...species], routes: [...routes] };
}
