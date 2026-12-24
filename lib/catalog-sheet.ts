/**
 * 시험 표준 엑셀 (2026-12-24 사용자: "기관이 표준 항목들을 모두 입력한다. 직접 입력, 사용 중인 폼 활용, 기타 입력 양식").
 *
 * 갈래마다 시트가 다르다. 견적이 나오는 출발점이 다르기 때문이다.
 *   독성: 동물종·경로·군 구성과 표준가
 *   효력: 질환 모델·역할별 군·평가 지표와 비용 다섯 칸
 *   PK:   채혈 방식·시점·검체와 동물 실험·검체당 분석 단가
 * 개별 분석은 분석마다 구성이 달라 그 화면의 엑셀을 쓴다 (components/cro/catalog/AnalysisView).
 *
 * 내려받으면 지금 표준이 채워져 있고, 아직 표준이 없는 시험은 이름만 든 빈 줄로 나온다.
 * 올리면 저장하지 않고 줄마다 새 줄·바뀜·같음·오류를 돌려준다. 저장은 기관 담당자가 결과를 보고 누른다.
 * 빈 칸은 "안 적음"이라 지금 값을 그대로 둔다. 금액은 숫자만 받는다.
 * 이 파일은 DB·화면을 모른다.
 */
import { CATEGORY_ORDER, ROUTES, SPECIES, newVariant, type CatalogItem, type CatalogRow } from "./catalog";
import { COST_KEYS, COST_LABEL, EMPTY5, PD_ROLE, PK_COLLECT, PK_MATRIX, PK_TYPES, emptyPk, kindOfCategory, newPdGroup, newPkGroup, type Kind, type PdDesign, type PdRole, type PkDesign } from "./kind-design";
import { parsePrice } from "./price-book";
import type { Cell, Sheet } from "./xlsx";

type In = string | number | null | undefined;
type Out = string | number | null;
export type StdKind = Exclude<Kind, "other">;

const ROLES: PdRole[] = ["normal", "vehicle", "positive", "test"];
const HEAD = ["대분류", "시험"];
export const STD_SHEETS: { kind: StdKind; name: string; cols: string[] }[] = [
  { kind: "tox", name: "독성", cols: [...HEAD, "동물종", "투여 경로", "시험법", "대조군 수", "시험군 수", "군당 암수 각(마리)", "회복 기간(주)", "투여", "기간(주)", "표준가(원)"] },
  { kind: "pd", name: "효력", cols: [...HEAD, "질환 모델", "유발 방법", "동물종", ...ROLES.map((r) => `${PD_ROLE[r]}군 수`), "군당 마릿수", "평가 지표", "기간(주)", ...COST_KEYS.map((k) => `${COST_LABEL[k][0]}(원)`)] },
  { kind: "pk", name: "PK", cols: [...HEAD, "동물종", "투여 경로", "시험 종류", "군 수", "군당 마릿수", "채혈 방식", "채혈 시점", "검체", "동물 실험(원)", "검체당 분석 단가(원)", "분석법 개발(원)", "보고서(원)", "표준가(원)"] },
];

const join = (xs: readonly string[] | undefined) => (xs?.length ? xs.join(", ") : null);
const priceOf = (r: CatalogRow) => r.std_price ?? r.price_min ?? null;
const pdOf = (r: CatalogRow): PdDesign | undefined => r.kd?.pd;
const pdN = (p: PdDesign | undefined, role: PdRole) => (p ? p.groups.filter((g) => g.role === role).length : null);
const pdPer = (p: PdDesign | undefined) => (p?.groups.length ? Math.max(...p.groups.map((g) => g.n)) || null : null);
const pkPer = (p: PkDesign | undefined) => (p?.groups.length ? Math.max(...p.groups.map((g) => g.n)) || null : null);

/** 한 줄 → 시트 칸 (머리 두 칸 뒤부터). 올린 값을 견줄 때도 이 모양으로 견준다 */
function cellsOf(kind: StdKind, r: CatalogRow): Out[] {
  if (kind === "tox") return [join(r.species), join(r.routes.length ? r.routes : r.route ? [r.route] : []), r.method, r.groups_ctrl, r.groups_test, r.per_sex, r.recovery_weeks, r.dosing, r.weeks, priceOf(r)];
  if (kind === "pd") {
    const p = pdOf(r);
    return [p?.model || r.method, p?.induction || null, join(r.species), ...ROLES.map((x) => pdN(p, x) || null), pdPer(p), join(p?.endpoints), r.weeks, ...COST_KEYS.map((k) => p?.costs[k] ?? null)];
  }
  const p = r.kd?.pk;
  return [join(r.species), join(r.routes.length ? r.routes : r.route ? [r.route] : []), join(p?.types), p?.groups.length || null, pkPer(p), p ? PK_COLLECT.find(([k]) => k === (p.collect ?? "serial"))![1] : null, join(p?.times), join(p?.matrix), p?.animal ?? null, p?.perSample ?? null, p?.dev ?? null, p?.report ?? null, p?.perSample == null ? priceOf(r) : null];
}

/** 내려받을 시트. 지금 표준 + 아직 표준이 없는 시험의 빈 줄, 마지막 시트는 고를 수 있는 값 목록 */
export function stdWorkbook(rows: CatalogRow[], items: CatalogItem[]): Sheet[] {
  const order = new Map(items.map((it, i) => [it.key, i]));
  const sheets: Sheet[] = STD_SHEETS.map((s) => {
    const mine = rows.filter((r) => kindOfCategory(r.category) === s.kind).sort((a, b) => (order.get(a.item_key) ?? 9999) - (order.get(b.item_key) ?? 9999) || a.sort - b.sort);
    const have = new Set(mine.map((r) => r.item_key));
    const blank = items.filter((it) => kindOfCategory(it.category) === s.kind && !have.has(it.key));
    const body: { cat: string; key: string; cells: Cell[] }[] = [
      ...mine.map((r) => ({ cat: r.category, key: r.item_key, cells: [r.category, r.item, ...cellsOf(s.kind, r)] as Cell[] })),
      ...blank.map((it) => ({ cat: it.category, key: it.key, cells: [it.category, it.item] as Cell[] })),
    ].sort((a, b) => CATEGORY_ORDER.indexOf(a.cat) - CATEGORY_ORDER.indexOf(b.cat) || (order.get(a.key) ?? 9999) - (order.get(b.key) ?? 9999));
    return { name: s.name, rows: [s.cols.map((v) => ({ v, bold: true })), ...body.map((b) => b.cells)], widths: s.cols.map((c, i) => (i === 1 ? 34 : i === 0 ? 22 : Math.max(12, c.length * 2 + 2))) };
  });
  const lists: [string, readonly string[]][] = [["동물종", SPECIES], ["투여 경로", ROUTES], ["PK 시험 종류", PK_TYPES], ["채혈 방식", PK_COLLECT.map(([, l]) => l)], ["검체", PK_MATRIX]];
  const n = Math.max(...lists.map(([, xs]) => xs.length));
  sheets.push({ name: "고를 수 있는 값", rows: [lists.map(([v]) => ({ v, bold: true })), ...Array.from({ length: n }, (_, i) => lists.map(([, xs]) => xs[i] ?? null))], widths: lists.map(() => 24) });
  return sheets;
}

export type StdLine = {
  sheet: string; row: number; status: "new" | "changed" | "same" | "error";
  category: string; item: string;
  /** 바뀌는 칸: [칸 이름, 지금, 올린 값] */
  changes: [string, string, string][];
  error?: string;
};

const txt = (v: In) => (v == null ? "" : String(v).trim());
const list = (v: In) => txt(v).split(/[,，、\n]/).map((s) => s.trim()).filter(Boolean);
const show = (v: Out) => (v == null || v === "" ? "" : typeof v === "number" ? v.toLocaleString("ko-KR") : v);

/**
 * 올린 시트를 지금 표준과 견준다. rows 는 저장할 줄(새 줄 + 바뀐 줄)만.
 * 같은 시험에서 동물종·경로(효력은 질환 모델)가 같은 줄을 고친다. 맞는 줄이 없으면 새 줄.
 */
export function readStd(sheets: { name: string; rows: In[][] }[], current: CatalogRow[], items: CatalogItem[]): { lines: StdLine[]; rows: CatalogRow[]; unknown: string[] } {
  const byName = new Map(items.map((it) => [`${it.category}::${it.item}`, it]));
  const lines: StdLine[] = [], rows: CatalogRow[] = [], unknown: string[] = [];
  const taken = new Set<string>();
  for (const sh of sheets) {
    const def = STD_SHEETS.find((s) => s.name === sh.name.trim());
    if (!def) { if (sh.name.trim() !== "고를 수 있는 값") unknown.push(sh.name); continue; }
    const head = (sh.rows[0] ?? []).map(txt);
    const at = def.cols.map((c) => head.indexOf(c));
    if (at[0] < 0 || at[1] < 0) { unknown.push(sh.name); continue; }
    sh.rows.slice(1).forEach((raw, i) => {
      const c = at.map((j) => (j < 0 ? null : raw[j] ?? null));
      const [category, item] = [txt(c[0]), txt(c[1])];
      const body = c.slice(2);
      if (body.every((v) => txt(v) === "")) return; // 이름만 든 빈 줄
      const line: StdLine = { sheet: def.name, row: i + 2, status: "same", category, item, changes: [] };
      lines.push(line);
      const it = byName.get(`${category}::${item}`);
      if (!it || kindOfCategory(it.category) !== def.kind) { line.status = "error"; line.error = it ? `${STD_SHEETS.find((s) => s.kind === kindOfCategory(it.category))?.name ?? "개별 분석"} 시트에 적어 주세요.` : "시험 이름이 양식과 달라요."; return; }
      const err = applyLine(def.kind, body, def.cols.slice(2));
      if (typeof err === "string") { line.status = "error"; line.error = err; return; }
      const cur = match(def.kind, current.filter((r) => r.item_key === it.key && !taken.has(r.id)), err);
      if (cur) taken.add(cur.id);
      const base = cur ?? newVariant(it);
      const next = err.apply(structuredClone(base));
      const before = cellsOf(def.kind, base), after = cellsOf(def.kind, next);
      line.changes = def.cols.slice(2).flatMap((name, k) => (show(before[k]) === show(after[k]) ? [] : [[name, show(before[k]), show(after[k])] as [string, string, string]]));
      if (!cur) { line.status = "new"; rows.push(next); }
      else if (line.changes.length) { line.status = "changed"; rows.push(next); }
    });
  }
  return { lines, rows, unknown };
}

/** 저장할 때 보낼 줄. 그 시험의 줄을 모두 보내야 순서(대표 조건)가 바뀌지 않는다: 있던 줄(바뀐 줄은 새 값) 뒤에 새 줄 */
export function stdPayload(current: CatalogRow[], changed: CatalogRow[]): CatalogRow[] {
  const keys = new Set(changed.map((r) => r.item_key));
  const next = new Map(changed.map((r) => [r.id, r]));
  const had = new Set(current.map((r) => r.id));
  return [...current.filter((r) => keys.has(r.item_key)).map((r) => next.get(r.id) ?? r), ...changed.filter((r) => !had.has(r.id))];
}

/** 에이전트가 보낸 시트 모양 검사: [{ name, rows: 칸 배열의 배열 }]. 시트 4개, 시트당 400줄, 줄당 30칸까지 */
export function cleanSheets(v: unknown): { name: string; rows: In[][] }[] | null {
  if (!Array.isArray(v) || !v.length || v.length > 4) return null;
  const out: { name: string; rows: In[][] }[] = [];
  for (const s of v) {
    const o = (s ?? {}) as { name?: unknown; rows?: unknown };
    if (typeof o.name !== "string" || !Array.isArray(o.rows) || o.rows.length > 400) return null;
    const rows: In[][] = [];
    for (const r of o.rows) {
      if (!Array.isArray(r) || r.length > 30) return null;
      if (r.some((c) => c != null && typeof c !== "string" && typeof c !== "number")) return null;
      rows.push(r.map((c) => (typeof c === "string" ? c.slice(0, 300) : (c as In))));
    }
    out.push({ name: o.name.slice(0, 40), rows });
  }
  return out;
}

type Parsed = { species: string[]; routes: string[]; model: string; apply: (r: CatalogRow) => CatalogRow };

/** 한 줄의 칸을 읽는다. 틀린 값이 있으면 무엇이 틀렸는지 글로 돌려준다 */
function applyLine(kind: StdKind, c: In[], names: string[]): Parsed | string {
  let bad = "";
  const at = (name: string) => c[names.indexOf(name)];
  const int = (name: string, max: number): number | undefined => {
    const t = txt(at(name));
    if (!t) return undefined;
    if (!/^\d+$/.test(t) || Number(t) > max) { bad ||= `${name} 칸은 0~${max} 숫자로 적어 주세요.`; return undefined; }
    return Number(t);
  };
  const money = (name: string): number | undefined => {
    const v = at(name);
    if (txt(v) === "") return undefined;
    const n = parsePrice(typeof v === "number" ? v : txt(v));
    if (n == null) { bad ||= `${name} 칸은 숫자만 적어 주세요.`; return undefined; }
    return n;
  };
  const pick = (name: string, allow: readonly string[]) => { const xs = list(at(name)); const no = xs.find((x) => !allow.includes(x)); if (no) bad ||= `${name} 칸의 "${no}"는 "고를 수 있는 값" 시트에 없어요.`; return xs; };
  const species = pick("동물종", SPECIES);
  const routes = names.includes("투여 경로") ? pick("투여 경로", ROUTES) : [];
  const weeks = names.includes("기간(주)") ? int("기간(주)", 200) : undefined;
  const common = (r: CatalogRow) => { if (species.length) r.species = species; if (routes.length) { r.routes = routes; r.route = routes[0]; } if (weeks != null) r.weeks = weeks; };

  if (kind === "tox") {
    const v = { ctrl: int("대조군 수", 20), test: int("시험군 수", 20), per: int("군당 암수 각(마리)", 200), rec: int("회복 기간(주)", 52), price: money("표준가(원)") };
    const [method, dosing] = [txt(at("시험법")), txt(at("투여"))];
    if (bad) return bad;
    return { species, routes, model: "", apply: (r) => {
      common(r);
      if (method) r.method = method;
      if (dosing) r.dosing = dosing;
      if (v.ctrl != null) r.groups_ctrl = v.ctrl;
      if (v.test != null) r.groups_test = v.test;
      if (v.per != null) r.per_sex = v.per;
      if (v.rec != null) r.recovery_weeks = v.rec;
      if (v.price != null) { r.std_price = v.price; r.price_min = v.price; }
      return r;
    } };
  }
  if (kind === "pd") {
    const n = ROLES.map((x) => int(`${PD_ROLE[x]}군 수`, 10));
    const per = int("군당 마릿수", 200);
    const costs = COST_KEYS.map((k) => money(`${COST_LABEL[k][0]}(원)`));
    const [model, induction, ends] = [txt(at("질환 모델")), txt(at("유발 방법")), list(at("평가 지표"))];
    if (bad) return bad;
    return { species, routes, model, apply: (r) => {
      common(r);
      const p: PdDesign = r.kd?.pd ?? { model: r.method ?? "", induction: "", groups: [], lanes: [], endpoints: [], costs: { ...EMPTY5 }, perGroup: { ...EMPTY5 }, perAnimal: null };
      if (model) { p.model = model; r.method = model; }
      if (induction) p.induction = induction;
      if (ends.length) p.endpoints = ends.slice(0, 20);
      // 역할별 군 수를 맞춘다: 있던 군은 그대로 두고, 모자라면 더하고 남으면 뒤에서 뺀다
      if (n.some((x) => x != null) || per != null) {
        const each = per ?? pdPer(p) ?? 0;
        p.groups = ROLES.flatMap((role, k) => {
          const had = p.groups.filter((g) => g.role === role);
          const want = n[k] ?? had.length;
          return [...had.slice(0, want), ...Array.from({ length: Math.max(0, want - had.length) }, () => newPdGroup(role, each))].map((g) => (per != null ? { ...g, n: per } : g));
        });
      }
      costs.forEach((v, k) => { if (v != null) p.costs = { ...p.costs, [COST_KEYS[k]]: v }; });
      r.kd = { ...r.kd, pd: p };
      return r;
    } };
  }
  const groups = int("군 수", 20), per = int("군당 마릿수", 200);
  // 시험 종류·채혈 시점은 기관이 적던 말을 그대로 받는다 (TK, "투여 전, 0.5h" 등)
  const types = list(at("시험 종류")), matrix = pick("검체", PK_MATRIX);
  const collectT = txt(at("채혈 방식")), collect = PK_COLLECT.find(([, l]) => l === collectT)?.[0];
  if (collectT && !collect) bad ||= `채혈 방식 칸의 "${collectT}"는 "고를 수 있는 값" 시트에 없어요.`;
  const times = list(at("채혈 시점")).slice(0, 24);
  const m = { animal: money("동물 실험(원)"), perSample: money("검체당 분석 단가(원)"), dev: money("분석법 개발(원)"), report: money("보고서(원)"), price: money("표준가(원)") };
  if (bad) return bad;
  const design = groups != null || per != null || types.length || collect || times.length || matrix.length || m.animal != null || m.perSample != null || m.dev != null || m.report != null;
  return { species, routes, model: "", apply: (r) => {
    common(r);
    if (design) {
      const p: PkDesign = r.kd?.pk ?? emptyPk();
      if (types.length) p.types = types;
      if (matrix.length) p.matrix = matrix;
      if (collect) p.collect = collect;
      if (times.length) p.times = times;
      if (groups != null || per != null) {
        const each = per ?? pkPer(p) ?? 0, want = groups ?? p.groups.length;
        p.groups = [...p.groups.slice(0, want), ...Array.from({ length: Math.max(0, want - p.groups.length) }, () => newPkGroup(each))].map((g) => (per != null ? { ...g, n: per } : g));
      }
      if (m.animal != null) p.animal = m.animal;
      if (m.perSample != null) p.perSample = m.perSample;
      if (m.dev != null) { p.dev = m.dev; if (!p.method) p.method = "dev"; }
      if (m.report != null) p.report = m.report;
      r.kd = { ...r.kd, pk: p };
    }
    if (m.price != null) { r.std_price = m.price; r.price_min = m.price; }
    return r;
  } };
}

/** 고칠 줄 찾기: 동물종·경로(효력은 질환 모델)가 같은 줄. 적지 않았으면 그 시험에 하나뿐인 줄 */
function match(kind: StdKind, cands: CatalogRow[], p: Parsed): CatalogRow | undefined {
  const same = cands.filter((r) => (!p.species.length || r.species[0] === p.species[0]) && (!p.routes.length || (r.routes[0] ?? r.route) === p.routes[0]) && (kind !== "pd" || !p.model || (r.kd?.pd?.model || r.method || "") === p.model));
  return same.length === 1 || (same.length > 1 && (p.species.length > 0 || p.routes.length > 0 || !!p.model)) ? same[0] : undefined;
}
