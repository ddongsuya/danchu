import { getSupabaseAdmin } from "./supabase";
import type { TablesInsert, TablesUpdate } from "./db-types";
import { orderToKeys } from "./schedule";
import { cleanKd, COST_KEYS, type KindDesign } from "./kind-design";
import { loadPriceBook, type PriceBook } from "./price-book-db";
import { pdStdPrice } from "./pd-price";
import { catalogItems, isNewId, itemKey, PER_SAMPLE_CATS, SPECIES, ROUTES, CATEGORY_ORDER, type CatalogRow, type CondPrice, type Glp } from "./catalog";

/** 0037 전 행은 routes 가 없다. 그때는 route 하나를 목록으로 본다 */
function routesOf(r: Record<string, unknown>): { route: string | null; routes: string[] } {
  const list = Array.isArray(r.routes) ? (r.routes as unknown[]).filter((x): x is string => typeof x === "string" && !!x) : [];
  const one = typeof r.route === "string" && r.route ? r.route : null;
  const routes = list.length ? list : one ? [one] : [];
  return { route: routes[0] ?? null, routes };
}

function fromDb(r: Record<string, unknown>): CatalogRow {
  return {
    id: String(r.id),
    item_key: String(r.item_key), category: String(r.category), item: String(r.item),
    available: r.available !== false,
    glp: (r.glp as Glp) || "both",
    species: Array.isArray(r.species) ? (r.species as string[]) : [],
    ...routesOf(r),
    method: (r.method as string | null) ?? null,
    groups_ctrl: (r.groups_ctrl as number | null) ?? null, groups_test: (r.groups_test as number | null) ?? null, per_sex: (r.per_sex as number | null) ?? null,
    recovery_weeks: (r.recovery_weeks as number | null) ?? null, recovery_per_sex: (r.recovery_per_sex as number | null) ?? null,
    dosing: (r.dosing as string | null) ?? null, weeks: (r.weeks as number | null) ?? null,
    includes: Array.isArray(r.includes) ? (r.includes as string[]) : [],
    options: Array.isArray(r.options) ? (r.options as CatalogRow["options"]) : [],
    unit: r.unit === "per_sample" ? "per_sample" : "total",
    price_min: (r.price_min as number | null) ?? null, price_max: (r.price_max as number | null) ?? null,
    ...extraOf(r.extra),
    note: (r.note as string | null) ?? null,
    last_amount: (r.last_amount as number | null) ?? null, last_weeks: (r.last_weeks as number | null) ?? null, last_quoted_at: (r.last_quoted_at as string | null) ?? null,
    source: (r.source as CatalogRow["source"]) || "empty",
    sort: typeof r.sort === "number" ? r.sort : 0,
    report_weeks: (r.report_weeks as number | null) ?? null,
    translation_weeks: (r.translation_weeks as number | null) ?? null,
    after_keys: Array.isArray(r.after_keys) ? (r.after_keys as string[]) : [],
    std_price: (r.std_price as number | null) ?? null,
    std_price_nonglp: (r.std_price_nonglp as number | null) ?? null,
    cond_prices: Array.isArray(r.cond_prices) ? (r.cond_prices as CondPrice[]) : [],
  };
}

/** extra 의 kd(갈래별 설계)는 따로 꺼낸다 */
function extraOf(raw: unknown): { extra: CatalogRow["extra"]; kd?: CatalogRow["kd"] } {
  if (!raw || typeof raw !== "object") return { extra: {} };
  const { kd, ...rest } = raw as Record<string, unknown>;
  const clean = cleanKd(kd);
  return { extra: rest as CatalogRow["extra"], ...(clean ? { kd: clean } : {}) };
}

/** 기관의 카탈로그 전체 (조합 행만, 항목·정렬 순) */
export async function loadCatalog(orgId: string): Promise<CatalogRow[]> {
  const sb = getSupabaseAdmin();
  if (!sb) return [];
  const { data, error } = await sb.from("cro_catalog").select("*").eq("org_id", orgId).order("sort").order("created_at");
  // 못 읽으면 빈 목록(= 첫 사용)으로 보이지 않게 오류로 (시험 목록 화면 "시험 목록을 불러오지 못했어요")
  if (error) throw new Error(`loadCatalog: ${error.message}`);
  const order = new Map(catalogItems().map((it, i) => [it.key, i]));
  return ((data ?? []) as Record<string, unknown>[]).map(fromDb).sort((a, b) => (order.get(a.item_key) ?? 9999) - (order.get(b.item_key) ?? 9999) || a.sort - b.sort);
}

/** 항목 키 → 조합 목록 (초안 채우기용) */
export async function catalogMap(orgId: string): Promise<Map<string, CatalogRow[]>> {
  const m = new Map<string, CatalogRow[]>();
  for (const r of await loadCatalog(orgId)) m.set(r.item_key, [...(m.get(r.item_key) ?? []), r]);
  return m;
}

const int = (v: unknown, max = 9999) => (typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= max ? Math.round(v) : typeof v === "string" && /^\d{1,7}$/.test(v) ? Math.min(max, Number(v)) : null);
const big = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.round(v) : typeof v === "string" && /^\d{1,13}$/.test(v) ? Number(v) : null);
const str = (v: unknown, max = 200) => (typeof v === "string" ? v.trim().slice(0, max) || null : null);
const arr = (v: unknown, allow?: readonly string[]) => (Array.isArray(v) ? (v as unknown[]).filter((x): x is string => typeof x === "string" && (!allow || allow.includes(x))).slice(0, 30) : []);
/** 표준가에 든 평가항목: 자주 쓰는 이름(INCLUDE_KEYS) 말고도 기관이 직접 적은 이름을 받는다 (2026-11-26). 겹치는 이름은 하나만 */
const names = (v: unknown, n = 30, len = 60) => (Array.isArray(v) ? [...new Set((v as unknown[]).flatMap((x) => (typeof x === "string" && x.trim() ? [x.replace(/\s+/g, " ").trim().slice(0, len)] : [])))].slice(0, n) : []);

/** 클라이언트 행 → DB 행 (입력값은 여기서만 정리한다). 항목이 스키마에 없으면 null */
function toDb(orgId: string, raw: unknown, valid: Map<string, { category: string; item: string }>, sort: number): TablesInsert<"cro_catalog"> | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const it = valid.get(String(r.item_key));
  if (!it) return null;
  const extra: Record<string, unknown> = {};
  if (r.extra && typeof r.extra === "object") {
    for (const [k, v] of Object.entries(r.extra as Record<string, unknown>)) {
      if (k === "kd") continue;
      if (typeof v === "string") extra[k] = v.slice(0, 300);
      else if (Array.isArray(v)) extra[k] = v.filter((x): x is string => typeof x === "string").slice(0, 20);
    }
  }
  const options = Array.isArray(r.options)
    ? (r.options as unknown[])
        .map((o) => (o && typeof o === "object" ? { name: str((o as { name?: unknown }).name, 80), amount: big((o as { amount?: unknown }).amount) } : null))
        .filter((o): o is { name: string; amount: number | null } => !!o && !!o.name)
        .slice(0, 20)
    : [];
  const routesPart = cleanRoutes(r);
  const species = arr(r.species, SPECIES);
  // 기준이 아닌(두 번째부터) 체크한 동물종·경로의 금액만 남긴다
  const cond_prices: CondPrice[] = [];
  for (const x of Array.isArray(r.cond_prices) ? (r.cond_prices as unknown[]) : []) {
    if (!x || typeof x !== "object") continue;
    const o = x as Record<string, unknown>;
    const price = big(o.price);
    if (price == null) continue;
    if (typeof o.species === "string" && species.indexOf(o.species) > 0 && !cond_prices.some((c) => c.species === o.species)) cond_prices.push({ species: o.species, price });
    else if (typeof o.route === "string" && routesPart.routes.indexOf(o.route) > 0 && !cond_prices.some((c) => c.route === o.route)) cond_prices.push({ route: o.route, price });
  }
  // 갈래별 설계가 있으면 표준가 한 칸도 그 값으로 맞춘다: 효력은 비용 다섯 칸 합, 약동학·개별 분석은 검체당 단가
  const kd = cleanKd(r.kd);
  const kdPrice = kd?.pd && COST_KEYS.some((k) => kd.pd!.costs[k] != null) ? COST_KEYS.reduce((a, k) => a + (kd.pd!.costs[k] ?? 0), 0)
    : kd?.pk?.perSample ?? kd?.other?.perSample ?? null;
  const perSampleKd = kd?.pk?.perSample != null || kd?.other?.perSample != null;
  if (kdPrice != null) { r.std_price = kdPrice; if (perSampleKd) r.unit = "per_sample"; }
  return {
    org_id: orgId, item_key: String(r.item_key), category: it.category, item: it.item,
    available: r.available !== false,
    glp: ["GLP", "Non-GLP", "both"].includes(String(r.glp)) ? String(r.glp) : "both",
    species,
    ...routesPart,
    cond_prices,
    method: str(r.method, 120),
    groups_ctrl: int(r.groups_ctrl, 20), groups_test: int(r.groups_test, 20), per_sex: int(r.per_sex, 200),
    recovery_weeks: int(r.recovery_weeks, 52), recovery_per_sex: int(r.recovery_per_sex, 100),
    dosing: str(r.dosing, 120), weeks: int(r.weeks, 200),
    includes: names(r.includes), options,
    unit: r.unit === "per_sample" || (r.unit == null && PER_SAMPLE_CATS.includes(it.category)) ? "per_sample" : "total",
    // 표준가 한 칸 (2026-11-06): 견적서(std_price)와 회신 초안(price_min)이 같은 값을 쓴다. 범위(상한)는 더 받지 않는다
    std_price: big(r.std_price) ?? big(r.price_min), price_min: big(r.std_price) ?? big(r.price_min), price_max: null,
    // 0055: 비GLP 표준가. 표준가보다 크거나 같으면 뜻이 없어 비운다
    std_price_nonglp: (() => { const ng = big(r.std_price_nonglp), sp = big(r.std_price) ?? big(r.price_min); return ng != null && (sp == null || ng < sp) ? ng : null; })(),
    extra: (kd ? { ...extra, kd } : extra) as TablesInsert<"cro_catalog">["extra"], note: str(r.note, 500),
    source: "manual",
    sort,
  };
}

/** 가능한 투여 경로 (최대 12개, 중복 없이). 첫 번째가 표준가 기준이라 route 에도 둔다 */
function cleanRoutes(r: Record<string, unknown>): { route: string | null; routes: string[] } {
  const { routes } = routesOf(r);
  const out: string[] = [];
  for (const x of routes) {
    const v = ROUTES.includes(x) ? x : str(x, 60);
    if (v && !out.includes(v)) out.push(v);
  }
  return { route: out[0] ?? null, routes: out.slice(0, 12) };
}

/**
 * 기관이 편집한 조합을 저장. id 가 uuid 면 갱신, 임시 id 면 새로 만든다. removed 의 id 는 삭제.
 * 저장 후 그 기관의 전체 카탈로그를 돌려준다 (새 id 반영).
 */
export async function upsertCatalog(orgId: string, rows: unknown[], removed: unknown[] = []): Promise<{ saved: number; rows: CatalogRow[]; error?: string }> {
  const sb = getSupabaseAdmin();
  if (!sb) return { saved: 0, rows: [], error: "저장소 미설정" };
  const valid = new Map(catalogItems().map((it) => [it.key, it]));
  const { data: mine } = await sb.from("cro_catalog").select("id").eq("org_id", orgId);
  const own = new Set((mine ?? []).map((x) => x.id as string));

  const del = removed.filter((x): x is string => typeof x === "string" && own.has(x));
  if (del.length) {
    const { error } = await sb.from("cro_catalog").delete().eq("org_id", orgId).in("id", del);
    if (error) return { saved: 0, rows: [], error: "삭제하지 못했어요." };
  }

  const updates: (TablesInsert<"cro_catalog"> & { id: string })[] = [];
  const inserts: TablesInsert<"cro_catalog">[] = [];
  const perItem = new Map<string, number>();
  let book: Promise<PriceBook | null> | undefined;
  for (const raw of rows) {
    const key = raw && typeof raw === "object" ? String((raw as { item_key?: unknown }).item_key) : "";
    const sort = perItem.get(key) ?? 0;
    perItem.set(key, sort + 1);
    const row = toDb(orgId, raw, valid, sort);
    if (!row) continue;
    await priceFromBook(row, () => (book ??= loadPriceBook(sb, orgId).catch(() => null)));
    const id = raw && typeof raw === "object" ? String((raw as { id?: unknown }).id ?? "") : "";
    if (id && !isNewId(id)) {
      if (!own.has(id)) continue; // 남의 행
      updates.push({ ...row, id });
    } else {
      inserts.push(row);
    }
  }
  if (updates.length) {
    const { error } = await sb.from("cro_catalog").upsert(updates, { onConflict: "id" });
    if (error) {
      console.error("cro_catalog update", error);
      return { saved: 0, rows: [], error: "저장하지 못했어요." };
    }
  }
  if (inserts.length) {
    const { error } = await sb.from("cro_catalog").insert(inserts);
    if (error) {
      console.error("cro_catalog insert", error);
      return { saved: 0, rows: [], error: "저장하지 못했어요." };
    }
  }
  return { saved: updates.length + inserts.length, rows: await loadCatalog(orgId) };
}

/**
 * 효력 모델 표준(0047): 단가표 사용량 규칙이 있으면 표준가·비용 다섯 칸을 단가표로 계산해 맞춘다.
 * 금액은 서버 코드만 계산한다 (화면이 보낸 금액은 쓰지 않는다). 단가표를 못 읽으면 그대로 둔다
 */
async function priceFromBook(row: TablesInsert<"cro_catalog">, getBook: () => Promise<PriceBook | null>) {
  const kd = (row.extra as { kd?: KindDesign } | null)?.kd;
  if (!kd?.pd?.uses?.length) return;
  const b = await getBook();
  if (!b) return;
  const r = pdStdPrice(kd.pd, b.items, b.marginPct);
  if (!r) return;
  kd.pd.costs = { ...r.buckets };
  row.std_price = r.missing ? null : r.total;
  row.price_min = row.std_price;
}

/** 일정 단계의 학습 키. 카탈로그 항목 키(대분류::시험)와 겹치지 않는다 */
export const stepKey = (name: string) => `step::${name}`;

type LearnItem = {
  seq?: number; category: string; name: string; avail: string | null; amount: number | null; weeks: number | null;
  unit?: string | null; unitPrice?: number | null; design?: Record<string, unknown> | null;
  /** 0029 일정 */
  reportWeeks?: number | null; translationWeeks?: number | null; afterSeqs?: number[];
};
type LearnStep = { seq: number; name: string; weeks: number | null; after: number[] };

/**
 * 제출값을 카탈로그의 "최근 회신"으로 되돌린다. 기관이 직접 입력한 칸은 건드리지 않는다.
 * 일정(0029): 최종보고서·번역 주수와 앞 단계는 가장 최근 제출값으로 바꾼다 (평균 아님). 앞 단계는 행 번호가 아니라 항목 키로 저장한다
 */
export async function learnFromSubmission(orgId: string, items: LearnItem[], steps: LearnStep[] = []): Promise<void> {
  const sb = getSupabaseAdmin();
  if (!sb) return;
  const valid = new Map(catalogItems().map((it) => [it.key, it]));
  const existing = await catalogMap(orgId);
  const now = new Date().toISOString();
  // 행 번호 → 학습 키 (항목은 항목 키, 일정 단계는 step::이름)
  const keyed = [
    ...items.filter((it) => typeof it.seq === "number").map((it) => ({ seq: it.seq as number, key: itemKey(it.category, it.name === it.category ? it.category : it.name) })),
    ...steps.map((st) => ({ seq: st.seq, key: stepKey(st.name) })),
  ];
  const afterBySeq: Record<number, number[]> = {};
  for (const it of items) if (typeof it.seq === "number") afterBySeq[it.seq] = it.afterSeqs ?? [];
  for (const st of steps) afterBySeq[st.seq] = st.after;
  const afterKeys = orderToKeys(keyed, afterBySeq);
  const updates: (TablesUpdate<"cro_catalog"> & { id: string })[] = [];
  const inserts: TablesInsert<"cro_catalog">[] = [];
  for (const it of items) {
    if (it.avail === "불가" || it.avail === "") continue;
    const key = itemKey(it.category, it.name === it.category ? it.category : it.name);
    const def = valid.get(key);
    if (!def) continue;
    const d = it.design ?? {};
    const species = Array.isArray(d.species) ? (d.species as string[]) : [];
    const route = typeof d.route === "string" ? d.route : null;
    const method = typeof d.method === "string" ? d.method : null;
    const learned = it.unit === "per_sample" ? it.unitPrice : it.amount;
    // 같은 조합 찾기: 종·경로·시험법이 맞는 행, 없으면 종만 맞는 행, 그것도 없고 행이 하나뿐이면 그 행
    const rows = existing.get(key) ?? [];
    const same = (a: string[] | null, b: string[] | null) => !a?.length || !b?.length || a.some((x) => b.includes(x));
    const match =
      rows.find((r) => same(species, r.species) && (!route || !r.routes.length || r.routes.includes(route)) && (!method || !r.method || r.method === method)) ??
      rows.find((r) => same(species, r.species)) ??
      (rows.length === 1 ? rows[0] : undefined);
    if (match) {
      const patch: TablesUpdate<"cro_catalog"> & { id: string } = {
        id: match.id, last_amount: learned ?? null, last_weeks: it.weeks ?? null, last_quoted_at: now,
        report_weeks: it.reportWeeks ?? null, translation_weeks: it.translationWeeks ?? null, after_keys: afterKeys[key] ?? [],
      };
      if (match.source !== "manual") {
        patch.source = "learned";
        if (!match.weeks && it.weeks) patch.weeks = it.weeks;
        // 시험 하나에 가능한 동물종·경로를 모은다. 기관이 직접 고친 행(manual)은 건드리지 않는다
        const sp = [...match.species, ...species.filter((x) => !match.species.includes(x))];
        if (sp.length !== match.species.length) patch.species = sp;
        if (route && !match.routes.includes(route)) { patch.routes = [...match.routes, route]; patch.route = match.routes[0] ?? route; }
        if (!match.method && method) patch.method = method;
      }
      updates.push(patch);
    } else {
      inserts.push({
        org_id: orgId, item_key: key, category: def.category, item: def.item,
        available: true, source: "learned",
        species, route, routes: route ? [route] : [], method,
        groups_ctrl: int(d.groups_ctrl, 20), groups_test: int(d.groups_test, 20), per_sex: int(d.per_sex, 200),
        recovery_weeks: int(d.recovery_weeks, 52), recovery_per_sex: int(d.recovery_per_sex, 100), dosing: str(d.dosing, 120),
        weeks: it.weeks ?? null, unit: it.unit === "per_sample" ? "per_sample" : "total",
        last_amount: learned ?? null, last_weeks: it.weeks ?? null, last_quoted_at: now, sort: rows.length,
        report_weeks: it.reportWeeks ?? null, translation_weeks: it.translationWeeks ?? null, after_keys: afterKeys[key] ?? [],
      });
    }
  }
  for (const u of updates) {
    const { id, ...patch } = u;
    const { error } = await sb.from("cro_catalog").update(patch).eq("id", id).eq("org_id", orgId);
    if (error) console.error("cro_catalog learn update", error);
  }
  if (inserts.length) {
    const { error } = await sb.from("cro_catalog").insert(inserts);
    if (error) console.error("cro_catalog learn insert", error);
  }
  const stepRows = steps.filter((st) => st.name).map((st) => ({ org_id: orgId, name: st.name.slice(0, 60), weeks: st.weeks, after_keys: afterKeys[stepKey(st.name)] ?? [], updated_at: now }));
  if (stepRows.length) {
    const { error } = await sb.from("cro_schedule_steps").upsert(stepRows, { onConflict: "org_id,name" });
    if (error) console.error("cro_schedule_steps learn", error);
  }
}

/** 기관이 전에 쓴 일정 단계 (초안 채우기용) */
export async function loadScheduleSteps(orgId: string): Promise<{ name: string; weeks: number | null; after_keys: string[] }[]> {
  const sb = getSupabaseAdmin();
  if (!sb) return [];
  const { data } = await sb.from("cro_schedule_steps").select("name, weeks, after_keys").eq("org_id", orgId).order("updated_at", { ascending: false }).limit(50);
  return (data ?? []).map((r) => ({ name: r.name, weeks: r.weeks, after_keys: Array.isArray(r.after_keys) ? r.after_keys : [] }));
}

/* ── 패키지 프리셋 제공 여부 ─────────────────────────────── */

export type OrgPreset = { preset_key: string; offered: boolean; package_price: number | null; note: string | null };

export async function loadOrgPresets(orgId: string): Promise<OrgPreset[]> {
  const sb = getSupabaseAdmin();
  if (!sb) return [];
  const { data } = await sb.from("cro_org_presets").select("preset_key, offered, package_price, note").eq("org_id", orgId);
  return (data ?? []) as OrgPreset[];
}

export async function upsertOrgPreset(orgId: string, p: { preset_key: string; offered: boolean; package_price: unknown; note: unknown }): Promise<boolean> {
  const sb = getSupabaseAdmin();
  if (!sb) return false;
  const { error } = await sb.from("cro_org_presets").upsert({ org_id: orgId, preset_key: p.preset_key, offered: !!p.offered, package_price: big(p.package_price), note: str(p.note, 300), updated_at: new Date().toISOString() }, { onConflict: "org_id,preset_key" });
  if (error) console.error("cro_org_presets", error);
  return !error;
}

/** 대분류 표시 순서 정렬 키 */
export const catOrder = (c: string) => { const i = CATEGORY_ORDER.indexOf(c); return i < 0 ? 999 : i; };
