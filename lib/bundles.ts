/**
 * 시험 묶음 (0061 cro_std_sheets kind=bundle, 2026-12-06 시안 "목록 + 묶음 한 장").
 * 구성은 "필요한 시험 찾아보기"와 같은 규칙(advise)에서 그대로 가져오고, 금액은 기관의 시험 표준에서만 온다.
 * 기관은 넣고 뺄 시험과 묶음 금액 방식(합계·할인·고정가)을 정한다. 순수 함수만 둔다.
 */
import { advise, type Answers } from "./advisor";
import { analysisOf, type AnaSheet } from "./analysis";
import { itemKey, type CatalogRow } from "./catalog";

const PHARMA: Answers = { stage: "1상 진입", auth: ["식약처"], indication: "그 외", duration: "1개월 이내", wocbp: "아니오", ped: "아니오", prior: ["없음"] };
const bio = (bioType: string, a: Answers): Answers => ({ ...PHARMA, product: "바이오의약품", bioType, bioSpecies: "설치류와 비설치류 모두", ...a });
const cgt = (cgtType: string): Answers => ({ product: "세포·유전자치료제", cgtType, stage: "1상 진입", auth: ["식약처"], route: "정맥", duration: "1개월 이내", prior: ["없음"] });
export const BUNDLES: { key: string; name: string; answers: Answers }[] = [
  { key: "합성의약품", name: "합성의약품 · 경구", answers: { ...PHARMA, product: "합성의약품", route: "경구", freq: "1일 1회", cns: "아니오" } },
  { key: "단클론항체", name: "바이오의약품 · 단클론항체", answers: bio("단클론항체", { route: "정맥", freq: "주 1회" }) },
  { key: "재조합 단백질·펩타이드", name: "바이오의약품 · 재조합 단백질·펩타이드", answers: bio("재조합 단백질·펩타이드", { route: "피하", freq: "1일 1회" }) },
  { key: "항체약물접합체", name: "바이오의약품 · 항체약물접합체", answers: bio("항체약물접합체", { indication: "진행암", route: "정맥", freq: "간헐" }) },
  { key: "백신", name: "바이오의약품 · 백신", answers: bio("백신", { bioSpecies: undefined, route: "근육", freq: "간헐" }) },
  { key: "동등생물의약품", name: "바이오의약품 · 동등생물의약품", answers: bio("동등생물의약품", { bioSpecies: "영장류만", route: "피하", freq: "주 1회" }) },
  { key: "세포치료제", name: "세포·유전자치료제 · 세포치료제", answers: cgt("세포치료제 (줄기세포·면역세포 등)") },
  { key: "유전자치료제", name: "세포·유전자치료제 · 유전자치료제", answers: cgt("유전자치료제 (AAV 등 벡터)") },
  { key: "건강기능식품", name: "건강기능식품 · 개별인정형", answers: { product: "건강기능식품", hfKind: "그 밖의 추출·정제·발효", hfAdverse: "아니오", hfIntake: "예", hfFood: "아니오", hfMarker: "있음", hfComplex: "아니오", prior: ["없음"] } },
  { key: "화장품", name: "화장품 · 새 원료", answers: { product: "화장품", cosPurpose: "새 원료의 사용기준 지정", cosListed: "아니오", cosUv: "예" } },
  { key: "의료기기", name: "의료기기 · 표면접촉 피부", answers: { product: "의료기기", mdContact: "표면접촉 · 피부", mdDuration: "B · 24시간 이상 30일 이내" } },
  { key: "화학물질", name: "화학물질 · 10~100톤", answers: { product: "화학물질·농약", chType: "일반 화학물질", chTon: "10톤 이상 100톤 미만", chGas: "아니오" } },
];

export type BundleTest = { id: string; itemKey: string; label: string; /** 기본 포함 */ on: boolean; species: string[] };
const memo = new Map<string, BundleTest[]>();
export function bundleTests(key: string): BundleTest[] {
  const hit = memo.get(key);
  if (hit) return hit;
  const b = BUNDLES.find((x) => x.key === key);
  const out: BundleTest[] = [];
  for (const t of b ? advise(b.answers).tests : []) {
    const sp = t.fill?.[`${t.category}.species`];
    const species = (Array.isArray(sp) ? sp : sp ? [sp] : []).filter((x) => x !== "미정" && x !== "기관 추천");
    out.push({ id: t.key, itemKey: itemKey(t.category, t.item), label: t.label, on: t.on, species });
  }
  memo.set(key, out);
  return out;
}

/** 기관이 정한 묶음. off: 뺀 기본 시험, add: 넣은 선택 시험 */
export type BundleSet = { off: string[]; add: string[]; mode: "sum" | "rate" | "fix"; rate: number; fixed: number | null };
export const EMPTY_BUNDLE: BundleSet = { off: [], add: [], mode: "sum", rate: 0, fixed: null };
export const inBundle = (b: BundleSet, t: BundleTest): boolean => (t.on ? !b.off.includes(t.id) : b.add.includes(t.id));

const strs = (v: unknown) => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === "string" && !!x))].slice(0, 60).map((x) => x.slice(0, 60)) : []);
const int = (v: unknown, max: number) => { const n = v == null || v === "" ? NaN : Number(v); return Number.isFinite(n) && n >= 0 ? Math.min(max, Math.round(n)) : null; };
export function cleanBundle(v: unknown): BundleSet {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  return { off: strs(o.off), add: strs(o.add), mode: o.mode === "rate" || o.mode === "fix" ? o.mode : "sum", rate: int(o.rate, 100) ?? 0, fixed: int(o.fixed, 99_999_999_999) };
}

/** 한 동물종의 금액 자리. row 가 있으면 시험 표준에 그 조건이 있다 */
export type BundlePrice = { /** 요청서의 동물종 이름 (종을 안 정한 시험은 빈 글자) */ asked: string; /** 시험 표준에 적힌 이름 */ species: string; price: number | null; perSample: boolean; /** 개별 분석 항목 단가로 견적하는 시험 */ byItem: boolean; rowId: string | null };
/** 랫드 ↔ SD 랫드, 개(비글) ↔ 비글, 원숭이(영장류) */
const bare = (x: string) => x.replace(/^개\((.*)\)$/, "$1").replace(/\(.*\)$/, "").trim();
const priceOf = (r: CatalogRow) => r.std_price ?? r.price_min ?? null;

/** 묶음의 한 시험을 기관의 시험 표준에서 찾는다. 동물종이 둘이면 둘 다 */
export function bundlePrices(t: BundleTest, catalog: readonly CatalogRow[], sheets: Readonly<Record<string, AnaSheet>> = {}): BundlePrice[] {
  const rows = catalog.filter((r) => r.item_key === t.itemKey && r.available);
  const hit = analysisOf(t.itemKey);
  const byItem = !!hit && !hit.focus && Object.keys(sheets[hit.key]?.price ?? {}).length > 0;
  const of = (asked: string, r: CatalogRow | undefined, species: string, price: number | null): BundlePrice => ({ asked, species, price, perSample: r?.unit === "per_sample", byItem: byItem && price == null, rowId: r?.id ?? null });
  if (!t.species.length) { const r = rows.find((x) => priceOf(x) != null) ?? rows[0]; return [of("", r, r?.species[0] ?? "", r ? priceOf(r) : null)]; }
  return t.species.map((asked) => {
    const s = bare(asked);
    const main = rows.find((r) => r.species[0]?.includes(s));
    if (main) return of(asked, main, main.species[0], priceOf(main));
    for (const r of rows) { const c = (r.cond_prices ?? []).find((x) => x.species?.includes(s)); if (c) return of(asked, r, c.species!, c.price); }
    const any = rows.find((r) => r.species.some((x) => x.includes(s)));
    return of(asked, any, any?.species.find((x) => x.includes(s)) ?? asked, null);
  });
}

export type BundleState = { tests: number; empty: number; sum: number; perSample: number; total: number | null };
export function bundleState(key: string, b: BundleSet, catalog: readonly CatalogRow[], sheets: Readonly<Record<string, AnaSheet>> = {}): BundleState {
  const out: BundleState = { tests: 0, empty: 0, sum: 0, perSample: 0, total: null };
  for (const t of bundleTests(key)) {
    if (!inBundle(b, t)) continue;
    out.tests++;
    const ps = bundlePrices(t, catalog, sheets);
    if (ps.some((p) => p.price == null && !p.byItem)) out.empty++;
    if (ps.some((p) => p.perSample || p.byItem)) out.perSample++;
    else out.sum += ps.reduce((a, p) => a + (p.price ?? 0), 0);
  }
  out.total = b.mode === "fix" ? b.fixed : b.mode === "rate" ? out.sum - Math.floor((out.sum * b.rate) / 100) : out.sum;
  return out;
}
