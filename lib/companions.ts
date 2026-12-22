/**
 * 본시험에 따라오는 시험 (2026-12-22): 회복시험·TK·분석법 검증·조제물분석·용량설정시험.
 *
 * 회복시험과 TK는 반복투여와 따로 관리하는 기관 표준이다 (사용자 결정 12-03·12-22). 본시험 표준가 안에 넣어 계산하지 않고,
 * 견적서에서도 본시험 아래 따로 한 줄이 된다. 줄은 본시험과 같은 요청 행(rfqSeq)을 써서 회신·비교표에서는 한 행으로 더해진다.
 *
 * - 회복시험: 시험 표준의 "일반독성::회복시험" 줄. 기간(recovery_weeks)마다 한 표준
 * - TK: "TK(독성동태)" 줄. 채혈 방식(extra.sampling: 위성군·본시험 동물)마다 한 표준. 분석법 검증이 따로 한 줄 붙는다
 * - extra.host 에 본시험 항목 키를 적으면 그 본시험에만 쓴다. 비우면 모든 반복투여시험에 쓴다
 * - 맞는 표준이 없으면 금액 없이 줄만 만든다. 다른 값으로 대신 계산하지 않는다
 *
 * 이 파일은 DB·화면을 모른다.
 */
import { newVariant, type CatalogRow } from "./catalog";
import type { Cat } from "./rfq-schema";
import { blankTest, dosingWeeks, testFromCatalog, type DocTest, type Rate, type TestRole } from "./quote-doc";

export const RECOVERY_KEY = "일반독성::회복시험";
const PK = "PK/TK/ADME·생체시료분석";
export const TK_KEY = `${PK}::TK(독성동태)`;
export const VALIDATION_KEY = `${PK}::분석법 검증(Full)`;
const FORMULATION = ["함량", "균질성", "안정성"].map((x) => `조제물분석::${x}`);
const DRF = ["용량결정(DRF) 2주", "용량결정(DRF) 1주", "용량결정(DRF) 4주"].map((x) => `일반독성::${x}`);

/** 채혈 방식 (TK 표준을 나누는 기준) */
export const TK_SAMPLING = ["위성군", "본시험 동물"] as const;

/** 회복시험·TK가 붙는 본시험 */
export const isRepeatDose = (category: string, item: string) => category === "일반독성" && /^반복|발육기/.test(item);

/** 본시험 표준가 안에 섞여 있는 회복·TK (따로 나누기 전의 시험 표준) */
export function mixedIn(c: Pick<CatalogRow, "category" | "item" | "recovery_weeks" | "includes">): ("recovery" | "tk")[] {
  if (!isRepeatDose(c.category, c.item)) return [];
  return [...(c.recovery_weeks ? ["recovery" as const] : []), ...(c.includes.some((x) => /^TK/i.test(x.trim())) ? ["tk" as const] : [])];
}

const hostOf = (c: CatalogRow) => (typeof c.extra?.host === "string" ? c.extra.host : "");

/** 같은 동물(랫드·마우스·비글)인가. 계통까지 같지 않아도 채혈·분석 표준은 그대로 쓴다 */
const kin = (a: string) => a.trim().split(/\s+/).pop() ?? "";

/** 이 본시험에 쓸 표준 한 줄. loose 면 계통이 달라도(SD·Wistar 랫드) 같은 동물이면 쓴다. 대표가 아닌 동물종이면 그 동물종 금액으로 좁힌다 (없으면 금액 없음) */
export function pickStandard(rows: readonly CatalogRow[], a: { host: string; species: string; weeks?: number; loose?: boolean }): CatalogRow | undefined {
  const fit = rows.filter((r) => r.available && (!hostOf(r) || hostOf(r) === a.host) && (a.weeks == null || r.recovery_weeks === a.weeks)
    && (!r.species.length || !a.species || r.species.includes(a.species) || (a.loose && r.species.some((s) => kin(s) === kin(a.species))) || r.species.every((s) => s.startsWith("in vitro"))));
  const score = (r: CatalogRow) => (hostOf(r) ? 4 : 0) + (r.species[0] === a.species ? 2 : r.species.includes(a.species) ? 1 : 0) + (r.std_price != null || r.kd ? 1 : 0);
  const best = [...fit].sort((x, y) => score(y) - score(x))[0];
  if (!best) return undefined;
  if (!a.species || !best.species.includes(a.species) || best.species[0] === a.species) return best;
  return { ...best, species: [a.species], std_price: best.cond_prices?.find((p) => p.species === a.species && !p.route)?.price ?? null, std_price_nonglp: null };
}

type Ctx = { byKey: ReadonlyMap<string, CatalogRow[]>; rates: ReadonlyMap<string, Rate[]>; /** 요청서가 따로 고른 시험 (그 시험은 붙이지 않는다) */ requested: ReadonlySet<string> };

function line(ctx: Ctx, host: DocTest, role: TestRole, key: string, weeks?: number): DocTest {
  const [category, item] = key.split("::");
  const row = pickStandard(ctx.byKey.get(key) ?? [], { host: host.itemKey, species: host.cond.species, loose: role === "tk", ...(weeks != null ? { weeks } : {}) });
  const title = role === "recovery" && weeks ? `회복시험 ${weeks}주` : item;
  const base = row ? testFromCatalog(row, ctx.rates.get(key) ?? []) : { ...blankTest(title, role === "recovery" || role === "drf" ? "tox" : "other"), itemKey: key, category, item };
  const cond = { ...base.cond, species: role === "tk" || role === "recovery" ? host.cond.species || base.cond.species : base.cond.species, ...(role === "recovery" ? { route: host.cond.route, recovery: weeks ? `${weeks}주` : "" } : {}) };
  // 회복 기간은 본시험 투여가 끝난 뒤 이어진다
  const recovery = role === "recovery" && weeks
    ? { weeks, startWeek: host.startWeek + 1 + (dosingWeeks(host.cond.dosing) ?? dosingWeeks(host.item) ?? 0), phases: [{ id: "p1", name: `회복 ${weeks}주`, start: 0, weeks, kind: "recovery" as const }] }
    : {};
  return {
    ...base, ...recovery, title, cond, std: { ...base.std, cond: { ...base.std.cond, species: cond.species, route: cond.route, recovery: cond.recovery } },
    ...(host.rfqSeq != null ? { rfqSeq: host.rfqSeq } : {}), role, partOf: host.uid,
  };
}

/** 기관이 가진 회복시험 표준의 회복 기간과 금액 (이 본시험에 맞는 것) */
export const recoveryWeeks = (host: DocTest, byKey: Map<string, CatalogRow[]>) => {
  const rows = byKey.get(RECOVERY_KEY) ?? [];
  return [...new Set(rows.flatMap((r) => (r.recovery_weeks ? [r.recovery_weeks] : [])))].sort((a, b) => a - b)
    .flatMap((w) => { const r = pickStandard(rows, { host: host.itemKey, species: host.cond.species, weeks: w }); return r ? [{ w, price: r.std_price ?? null }] : []; });
};
/** 회복시험 줄 하나 (견적서에서 회복시험을 붙일 때도 쓴다) */
export const recoveryLine = (ctx: Omit<Ctx, "requested">, host: DocTest, weeks: number) => line({ ...ctx, requested: new Set() }, host, "recovery", RECOVERY_KEY, weeks);
/** TK 줄. 분석법 검증은 견적서에 없을 때만 함께 붙인다 */
export function tkLines(ctx: Omit<Ctx, "requested">, host: DocTest, docKeys: ReadonlySet<string>): DocTest[] {
  const c = { ...ctx, requested: new Set<string>() };
  return [line(c, host, "tk", TK_KEY), ...(docKeys.has(VALIDATION_KEY) ? [] : [line(c, host, "validation", VALIDATION_KEY)])];
}

export type Asked = { recovery: string; tk: string; formulation: string; doseRange: string };
export type Attached = { tests: DocTest[]; /** 회신 초안의 확인 칸 이름 (lib/catalog prefillRow) 가운데 이 줄들이 맡은 것 */ covered: string[] };

/**
 * 요청서 조건으로 본시험에 붙일 줄. host 는 표준 그대로의 본시험, src 는 그 시험 표준 줄.
 * 표준가에 회복·TK가 섞여 있는 본시험은 두 번 더하지 않게 붙이지 않는다 (확인할 곳에서 나누기로 안내)
 */
export function attachLines(ctx: Ctx, host: DocTest, src: Pick<CatalogRow, "category" | "item" | "recovery_weeks" | "includes">, asked: Asked, docKeys: ReadonlySet<string>): Attached {
  const tests: DocTest[] = [];
  const covered: string[] = [];
  const mixed = mixedIn(src);
  const repeat = isRepeatDose(host.category, host.item);
  const included = (k: string) => src.includes.some((x) => x.startsWith(k));
  const free = (key: string) => !ctx.requested.has(key) && !docKeys.has(key) && !tests.some((t) => t.itemKey === key);

  const w = parseInt(asked.recovery, 10);
  if (repeat && Number.isFinite(w) && w > 0 && !mixed.includes("recovery")) {
    tests.push(line(ctx, host, "recovery", RECOVERY_KEY, w));
    covered.push(`회복군 ${asked.recovery}`);
  }
  if (repeat && asked.tk === "포함" && !mixed.includes("tk")) {
    if (!ctx.requested.has(TK_KEY)) tests.push(line(ctx, host, "tk", TK_KEY));
    if (free(VALIDATION_KEY)) tests.push(line(ctx, host, "validation", VALIDATION_KEY));
    covered.push("TK 병행");
  }
  if (repeat && asked.formulation === "포함" && !included("조제물분석")) {
    // 요청서가 조제물분석을 따로 골랐으면 그 줄을 쓴다. 기관이 등록한 항목만 붙이고, 하나도 없으면 함량 한 줄을 금액 없이 둔다
    if (![...ctx.requested].some((k) => k.startsWith("조제물분석::"))) {
      const have = FORMULATION.filter((k) => (ctx.byKey.get(k) ?? []).some((r) => r.available));
      for (const k of have.length ? have : FORMULATION.slice(0, 1)) if (free(k)) tests.push(line(ctx, host, "formulation", k));
    }
    covered.push("조제물분석");
  }
  if (repeat && asked.doseRange === "포함") {
    if (![...ctx.requested].some((k) => DRF.includes(k)) && !DRF.some((k) => docKeys.has(k))) {
      const key = DRF.find((k) => pickStandard(ctx.byKey.get(k) ?? [], { host: host.itemKey, species: host.cond.species })) ?? DRF[0];
      tests.push(line(ctx, host, "drf", key));
    }
    covered.push("용량설정시험");
  }
  return { tests, covered };
}

/** 본시험 하나와 거기 붙은 줄 */
export const withParts = (tests: readonly DocTest[], uid: string) => tests.filter((t) => t.uid === uid || t.partOf === uid);

/** 나눌 때 본시험 금액에서 떼어 낼 값. 대표 조건과 조건별 금액(cond_prices 순서)마다 기관이 적는다 */
export type SplitAmounts = { rep: number; conds: number[] };

/**
 * 본시험 표준가에 섞인 회복시험·TK를 따로 관리하는 표준으로 나눈다. 두 표준의 합은 나누기 전 금액과 같다.
 * 떼어 낼 금액이 본시험 금액보다 크면 null
 */
export function splitStandard(row: CatalogRow, part: "recovery" | "tk", a: SplitAmounts): { host: CatalogRow; made: CatalogRow } | null {
  const price = row.std_price ?? row.price_min;
  const conds = row.cond_prices ?? [];
  if (!mixedIn(row).includes(part) || price == null || a.rep <= 0 || a.rep >= price) return null;
  if (conds.some((c, i) => !(a.conds[i] > 0) || (c.price != null && a.conds[i] >= c.price))) return null;
  const host: CatalogRow = {
    ...row, std_price: price - a.rep, price_min: price - a.rep,
    cond_prices: conds.map((c, i) => ({ ...c, price: c.price == null ? c.price : c.price - a.conds[i] })),
    ...(part === "recovery" ? { recovery_weeks: null, recovery_per_sex: null } : { includes: row.includes.filter((x) => !/^TK/i.test(x.trim())) }),
  };
  const [category, item] = (part === "recovery" ? RECOVERY_KEY : TK_KEY).split("::");
  const made = newVariant({ key: `${category}::${item}`, category: category as Cat, item }, {
    glp: row.glp, species: [...row.species], route: row.route, routes: [...(row.routes ?? [])], unit: "total", std_price: a.rep, price_min: a.rep, source: "manual", extra: { host: row.item_key },
    cond_prices: conds.map((c, i) => ({ ...c, price: a.conds[i] })),
    ...(part === "recovery" ? { recovery_weeks: row.recovery_weeks, weeks: row.recovery_weeks, per_sex: row.recovery_per_sex, groups_ctrl: row.groups_ctrl ? 1 : null, groups_test: row.groups_test ? 1 : null } : {}),
  });
  return { host, made };
}
