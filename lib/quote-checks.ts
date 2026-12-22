/**
 * 견적서의 확인할 곳 (2026-12-22, 4단계 시안 1안 "확인 카드형").
 * 기관 담당자는 견적서 전체가 아니라 여기 나온 곳만 본다: 금액이 없는 줄, 기관 기준과 다른 조건, 요청서 빈칸, 표준가에 섞인 회복·TK.
 * 네 갈래(독성·효력·약동학·개별 분석)가 같은 규칙을 쓴다. 이 파일은 DB·화면을 모른다.
 */
import type { CatalogRow } from "./catalog";
import { isInVitroItem } from "./quote-items";
import { isRepeatDose, mixedIn } from "./companions";
import { anaFor, anaOpen, type AnaSheet } from "./analysis";
import { emptyOther, kindStdPrice } from "./kind-design";
import { pdQuote } from "./pd-quote";
import { docTotals, switchCond, testFromCatalog, testKind, testLines, type DocData, type DocTest, type Rate, type Todo } from "./quote-doc";
import type { QuoteRules } from "./quote-rules";
import type { Values } from "./rfq-schema";

const str = (p: Values, k: string) => { const v = p[k]; return Array.isArray(v) ? v.join(", ") : typeof v === "string" ? v.trim() : ""; };
const unset = (v: string) => !v || v === "미정" || v === "기관 추천" || v === "기관 제안";

/** 비GLP 요청의 조정 칸 이름 (직접 넣은 금액 줄의 이름으로도 쓴다) */
export const NONGLP_LABEL = "Non-GLP 전환";

/** 요청 조건 → 확인할 곳. GLP 여부는 견적서 조건으로 옮긴다 (금액은 기관 계산 규칙이 정한다) */
export function withTodos(t: DocTest, src: CatalogRow, payload: Values, left: readonly string[]): DocTest {
  const get = (id: string) => str(payload, `${t.category}.${id}`);
  const todos: Todo[] = [];
  const blank = (key: string, label: string, std: string) => todos.push({ kind: "blank", key, label, asked: "", std });
  const glp = get("glpLevel");
  let cond = t.cond;
  if (unset(glp)) blank("glp", "GLP 여부", t.cond.glp);
  else if (glp === "GLP" || glp === "Non-GLP") cond = { ...cond, glp };
  const routed = !!t.cond.route && !/^해당 없음/.test(t.cond.route);
  const animal = !isInVitroItem(t.item) && !t.cond.species.startsWith("in vitro") && testKind(t) !== "other";
  if (animal && t.cond.species && unset(get("species"))) blank("species", "동물종", t.cond.species);
  if (animal && testKind(t) !== "pd" && routed && unset(str(payload, "route"))) blank("route", "투여 경로", t.cond.route);
  if (isRepeatDose(t.category, t.item)) {
    if (unset(get("recovery"))) blank("recovery", "회복시험", mixedIn(src).includes("recovery") ? t.cond.recovery : "없음");
    if (unset(get("tk"))) blank("tk", "TK 병행", mixedIn(src).includes("tk") ? "포함" : "미포함");
    for (const m of mixedIn(src)) todos.push({ kind: "mixed", key: m, label: m === "recovery" ? "회복시험" : "TK", asked: "", std: m === "recovery" ? `${src.recovery_weeks}주` : "포함" });
  }
  // 군·평가지표가 비어 있는 효력 요청 (설계를 채우기 전에는 합계를 내지 않는다)
  if (testKind(t) === "pd") {
    if (!t.kd?.pd?.groups.length || t.kd.pd.groups.every((g) => !g.n)) blank("design", "군 구성", "");
    else if (unset(get("groups"))) blank("groups", "군 구성", `${t.kd.pd.groups.length}군, ${t.kd.pd.groups.reduce((a, g) => a + g.n, 0)}마리`);
    if (unset(get("endpoints")) && t.kd?.pd?.endpoints.length) blank("endpoints", "평가 지표", t.kd.pd.endpoints.join(", ").slice(0, 120));
  }
  // 요청이 여러 동물종이면 이 줄은 한 종의 금액이다
  const asked = Array.isArray(payload[`${t.category}.species`]) ? (payload[`${t.category}.species`] as string[]).filter((x) => !unset(x)) : [];
  if (animal && asked.length > 1) todos.push({ kind: "diff", key: "species", label: "동물종", asked: asked.join(", "), std: t.cond.species });
  // 금액 칸으로 따로 나오는 것(동물종·경로별 금액, 비GLP)은 빼고 적는다
  for (const c of left) {
    if (/금액 확인$|^(Non-)?GLP 수행$/.test(c) || (c === "동물종" && (!animal || asked.length > 1))) continue;
    const value: Record<string, [string, string]> = {
      동물종: [get("species"), t.cond.species], 투여경로: [str(payload, "route"), t.cond.route], 시험법: [get("method"), t.cond.guideline], "질환 모델": [get("method"), t.cond.guideline],
      조직병리: ["포함", "미포함"], 노출증명: ["포함", "미포함"],
    };
    const [a, b] = value[c] ?? [c.replace(/^회복군 /, ""), c.startsWith("회복군") ? t.std.cond.recovery : ""];
    todos.push({ kind: "diff", key: `c:${c}`.slice(0, 40), label: c.startsWith("회복군") ? "회복시험" : c, asked: a, std: b });
  }
  return { ...t, cond, ...(todos.length ? { todos } : {}) };
}

/** 견적서 직접 만들기의 공통 조건. 비운 칸은 기관 기준으로 넣고 확인할 곳에 남긴다 */
export type Common = { species: string; route: string; glp: string };

/** 직접 고른 시험 표준 한 줄 → 견적서 시험. 기관이 하는 동물종·경로면 그 조건의 표준가로, 아니면 기준과 다른 조건으로 남긴다 */
export function directTest(c: CatalogRow, rates: Rate[], a: Common): DocTest {
  const t = testFromCatalog(c, rates);
  const routes = c.routes.length ? c.routes : c.route ? [c.route] : [];
  const animal = !isInVitroItem(c.item) && !(c.species[0] ?? "").startsWith("in vitro") && testKind(t) !== "other";
  const left: string[] = [];
  const pick = (asked: string, list: string[], label: string) => { if (!animal || !asked || !list.length || /^해당 없음/.test(list[0])) return undefined; if (list.includes(asked)) return asked; left.push(label); return undefined; };
  const species = pick(a.species, c.species, "동물종"), route = pick(a.route, routes, "투여경로");
  const on = species || route ? switchCond(t, { species, route }) : t;
  return withTodos(on, c, { [`${c.category}.species`]: a.species ? [a.species] : [], [`${c.category}.glpLevel`]: a.glp, route: a.route }, left);
}

export type CheckKind = "price" | "blank" | "diff" | "mixed";
export type Check = { id: string; uid: string; kind: CheckKind; key: string; label: string; asked: string; std: string; done: boolean };

/** 이 줄의 금액이 아직 정해지지 않았는가. 갈래마다 금액이 나오는 칸이 다르다 */
export function priceMissing(t: DocTest): boolean {
  const k = testKind(t);
  if (t.extras.some((x) => x.id === PRICE_LINE && x.amount > 0)) return false;
  if (k === "tox") return !(t.std.price && t.std.price > 0);
  if (k === "pd") { const q = pdQuote(t); return q ? q.cur.missing > 0 || q.cur.total <= 0 : !(kindStdPrice("pd", t.std.kd) ?? 0); }
  const o = k === "other" ? t.kd?.other : undefined;
  if (o?.ana?.use && anaOpen(o.ana, o.n)) return true;
  return testLines(t).total <= 0;
}

/** 개별 분석 시험에 기관의 항목 단가를 붙인다 (0061). text 는 의뢰자가 적은 분석 내용 */
export function withAnalysis(t: DocTest, sheets: Readonly<Record<string, AnaSheet>>, text = "", n = t.kd?.other?.n ?? 0): DocTest {
  if (testKind(t) !== "other") return t;
  const o = t.kd?.other ?? emptyOther();
  const ana = anaFor(sheets, t.itemKey, text, n, testLines({ ...t, kd: { ...t.kd, other: { ...o, n: Math.max(1, n) } } }).total > 0);
  return ana ? { ...t, kd: { ...t.kd, other: { ...o, n, ana } } } : t;
}

/** 확인할 곳에서 넣은 이번 견적 금액 줄 (약동학·개별 분석·효력의 1식 금액) */
export const PRICE_LINE = "price";

/** 비GLP 요청인데 기관 계산 규칙으로 금액이 바뀌지 않았는가 */
export function nonGlpOpen(t: DocTest, rules: QuoteRules | null | undefined): boolean {
  return t.cond.glp === "Non-GLP" && t.std.cond.glp === "GLP" && !priceMissing(t) && t.std.price !== 0 && !testLines(t, rules).lines.some((l) => l.kind === "nonglp");
}

/** 견적서 전체의 확인할 곳 (처리한 것도 done 으로 함께 돌려준다. 다시 고칠 수 있게) */
export function docChecks(data: DocData): Check[] {
  const out: Check[] = [];
  for (const t of data.tests) {
    const add = (kind: CheckKind, key: string, label: string, done: boolean, asked = "", std = "") => out.push({ id: `${t.uid}:${kind}:${key}`, uid: t.uid, kind, key, label, asked, std, done });
    if (priceMissing(t)) add("price", "price", "금액", false);
    // 분석 항목은 요청 글에서 고른 값이라 금액이 다 있어도 기관이 한 번 확인한다
    else if (t.kd?.other?.ana?.use) add("price", "ana", "분석 항목", !!t.kd.other.ana.ok);
    const todos = t.todos ?? [];
    if (nonGlpOpen(t, data.rules)) {
      const line = t.extras.some((x) => x.label === NONGLP_LABEL);
      add("diff", "nonglp", "GLP 여부", line || todos.some((x) => x.key === "nonglp" && x.done), "Non-GLP", "GLP");
    }
    for (const x of todos) if (x.key !== "nonglp") add(x.kind, x.key, x.label, !!x.done, x.asked, x.std);
  }
  return out;
}
export const openChecks = (data: DocData) => docChecks(data).filter((c) => !c.done && c.kind !== "mixed");

/** 제출 전에 막는 까닭. 비면 미리보기로 갈 수 있다 */
export function blockers(data: DocData): string[] {
  const out: string[] = [];
  const open = openChecks(data).length;
  if (!data.tests.length) out.push("견적서에 시험이 없어요.");
  if (open) out.push(`확인할 곳 ${open}곳이 남았어요.`);
  if (data.tests.length && !open && docTotals(data).supply <= 0) out.push("공급가액이 0원이라 제출할 수 없어요. 조정이나 할인을 확인해 주세요.");
  return out;
}

/* ── 처리 ── */

const patch = (data: DocData, uid: string, f: (t: DocTest) => DocTest): DocData => ({ ...data, tests: data.tests.map((t) => (t.uid === uid ? f(t) : t)) });
const mark = (t: DocTest, key: string, done = true, add?: Todo): DocTest => {
  const has = (t.todos ?? []).some((x) => x.key === key);
  const list = has ? (t.todos ?? []).map((x) => (x.key === key ? { ...x, ...(done ? { done: true } : { done: undefined }) } : x)) : add ? [...(t.todos ?? []), { ...add, done }] : t.todos ?? [];
  return { ...t, todos: list };
};

/** 이번 견적 금액을 넣는다. 독성은 표준가 자리, 나머지 갈래는 1식 금액 줄에 (null 이면 지운다) */
export function enterPrice(data: DocData, uid: string, amount: number | null): DocData {
  return patch(data, uid, (t) => {
    if (testKind(t) === "tox") return { ...t, std: { ...t.std, price: amount } };
    const rest = t.extras.filter((x) => x.id !== PRICE_LINE);
    return { ...t, extras: amount ? [{ id: PRICE_LINE, label: "시험 금액", amount }, ...rest] : rest };
  });
}

/** 기준과 다른 조건을 금액으로 처리한다 (더하기·빼기). null 이면 다시 연다 */
export function settleAmount(data: DocData, uid: string, c: Pick<Check, "key" | "label" | "asked"> & { std?: string }, amount: number | null): DocData {
  const id = `d:${c.key}`.slice(0, 40);
  const label = c.key === "nonglp" ? NONGLP_LABEL : [c.label, c.asked].filter(Boolean).join(" ").slice(0, 80);
  return patch(data, uid, (t) => {
    const rest = t.extras.filter((x) => x.id !== id);
    const next = mark(t, c.key, amount != null, { kind: "diff", key: c.key, label: c.label, asked: c.asked, std: "" });
    const out = { ...next, why: dropMemo(t.why, c.label), extras: amount ? [...rest, { id, label, amount }] : rest };
    return amount != null ? withModel(out, c.label, c.asked, c.std ?? "") : withModel(out, c.label, c.std ?? "", c.asked);
  });
}

/** 질환 모델을 요청대로(또는 기관 기준으로) 바꾸면 시험 이름과 설계의 모델도 같이 바뀐다. 이름을 직접 고친 시험은 이름을 그대로 둔다 */
const withModel = (t: DocTest, label: string, to: string, from: string): DocTest =>
  label !== "질환 모델" || !to || !t.kd?.pd ? t : { ...t, title: t.title === `${from} 효력시험` ? `${to} 효력시험` : t.title, kd: { ...t.kd, pd: { ...t.kd.pd, model: to } } };

const memoOf = (label: string, asked: string, std: string) => `${label}: 요청 ${asked || "없음"}, 견적 ${std || "기관 기준"}`;
const dropMemo = (why: string | undefined, label: string) => (why ?? "").split("\n").filter((x) => x && !x.startsWith(`${label}: 요청 `)).join("\n");

/** 기관 기준대로 견적하고 고객에게 한 줄 남긴다 (비교표의 "요청과 다르게 설계한 이유") */
export function settleStandard(data: DocData, uid: string, c: Pick<Check, "key" | "label" | "asked" | "std">): DocData {
  const id = `d:${c.key}`.slice(0, 40);
  return patch(data, uid, (t) => {
    const next = mark(t, c.key, true, { kind: "diff", key: c.key, label: c.label, asked: c.asked, std: c.std });
    return withModel({
      ...next, extras: t.extras.filter((x) => x.id !== id),
      ...(c.key === "nonglp" ? { cond: { ...t.cond, glp: "GLP" } } : {}),
      why: [dropMemo(t.why, c.label), memoOf(c.label, c.asked, c.std)].filter(Boolean).join("\n"),
    }, c.label, c.std, c.asked);
  });
}

/** 요청서 빈칸을 확인한다. 같은 분야의 같은 빈칸은 요청서에서 한 칸이라 함께 확인된다 (투여 경로는 요청서 전체에 한 칸). GLP 여부는 붙은 줄에도 옮긴다 */
export function settleBlank(data: DocData, uid: string, key: string, value?: string): DocData {
  const cat = data.tests.find((t) => t.uid === uid)?.category;
  const hit = new Set(data.tests.filter((t) => (key === "route" || t.category === cat) && (t.todos ?? []).some((x) => x.kind === "blank" && x.key === key)).map((t) => t.uid));
  const glp = key === "glp" && (value === "GLP" || value === "Non-GLP") ? value : null;
  return {
    ...data,
    tests: data.tests.map((t) => {
      if (hit.has(t.uid)) { const next = mark(t, key); return glp ? { ...next, cond: { ...t.cond, glp } } : next; }
      return glp && t.partOf && hit.has(t.partOf) ? followGlp(t, glp) : t;
    }),
  };
}

/** 붙은 줄의 GLP 여부는 본시험을 따른다. 표준이 비GLP인 줄(용량설정시험 등)은 그대로 둔다 */
export const followGlp = (t: DocTest, glp: string): DocTest => (t.std.cond.glp === "GLP" && (glp === "GLP" || glp === "Non-GLP") ? { ...t, cond: { ...t.cond, glp } } : t);

/** 본시험 바로 아래(이미 붙은 줄 뒤)에 줄을 넣는다 */
export function addParts(data: DocData, hostUid: string, parts: readonly DocTest[]): DocData {
  const host = data.tests.find((t) => t.uid === hostUid);
  if (!host) return data;
  const at = data.tests.reduce((m, t, i) => (t.uid === hostUid || t.partOf === hostUid ? i : m), -1) + 1;
  const add = parts.map((t) => followGlp(t, host.cond.glp));
  return { ...data, tests: [...data.tests.slice(0, at), ...add, ...data.tests.slice(at)] };
}

/** 요청한 기간의 회복시험 표준이 없을 때, 기관에 있는 다른 기간의 표준으로 바꾸고 본시험에 한 줄 남긴다 */
export function swapRecovery(data: DocData, uid: string, next: DocTest): DocData {
  const cur = data.tests.find((t) => t.uid === uid);
  if (!cur?.partOf) return data;
  const memo = memoOf("회복시험", cur.cond.recovery, next.cond.recovery);
  return {
    ...data,
    tests: data.tests.map((t) => (t.uid === uid ? { ...followGlp(next, cur.cond.glp), uid } : t.uid === cur.partOf ? { ...t, why: [dropMemo(t.why, "회복시험"), memo].filter(Boolean).join("\n") } : t)),
  };
}

/** 시험을 뺀다. 본시험을 빼면 붙은 줄도 함께 빠진다 */
export const dropTest = (tests: readonly DocTest[], uid: string): DocTest[] => tests.filter((t) => t.uid !== uid && t.partOf !== uid);

/** 견적서를 만든 뒤 기관이 시험 표준의 금액을 바꿨으면 지금 표준가. 견적서 금액은 그대로 두고 알리기만 한다 (상황 G3) */
export function stdMoved(t: DocTest, row: CatalogRow | undefined): number | null {
  if (!row || testKind(t) !== "tox" || !t.std.price || row.std_price == null || row.std_price === t.std.price) return null;
  const rep = (!row.species.length || row.species[0] === t.cond.species) && (!row.route || !t.cond.route || row.route === t.cond.route);
  return rep ? row.std_price : null;
}
export const adoptStd = (data: DocData, uid: string, price: number): DocData => patch(data, uid, (t) => ({ ...t, std: { ...t.std, price } }));
