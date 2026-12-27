/**
 * 단가표 모양 (0061, 2026-12-06 시안 "표 바로 입력"). 분류·칸·고르는 값·단위를 기관이 정한다.
 * 단추가 넣어 둔 것은 숨기기만 하고, 기관이 추가한 것은 지울 수 있다. 가격은 여기 없다.
 * 순수 함수만 둔다. cro_price_settings.sheet 에 그대로 저장한다.
 */
import type { AnyCat, AnyUnit } from "./price-book";

/** own: 기관이 추가함 (지우기 가능) */
export type SheetCol = { k: string; label: string; hide?: boolean; own?: boolean };
export type SheetCat = { k: AnyCat; label: string; hide?: boolean; own?: boolean; cols: SheetCol[] };
/** 칸(분류.칸)마다 숨긴 처음 값과 추가한 값 */
export type SheetVals = Record<string, { hide: string[]; add: string[] }>;
/** 행렬로 볼 때의 모양. 칸 열쇠, 빈 글자는 없음 */
export type Matrix = { tab: string; r1: string; r2: string; c: string };
export type PriceSheet = { cats: SheetCat[]; vals: SheetVals; units: AnyUnit[]; /** 기관이 바꾼 분류의 행렬 모양 */ mx?: Record<string, Matrix> };

export const STRAIN_GROUPS: { group: string; values: [strain: string, species: string][] }[] = [
  { group: "설치류 비근교계(outbred)", values: [["ICR(CD-1)", "마우스"], ["SD", "랫드"], ["Wistar(Han)", "랫드"], ["Hartley", "기니피그"], ["시리안", "햄스터"]] },
  { group: "설치류 근교계(inbred)", values: [["C57BL/6", "마우스"], ["BALB/c", "마우스"], ["B6C3F1", "마우스"], ["DBA/1", "마우스"], ["F344", "랫드"], ["Lewis", "랫드"]] },
  { group: "설치류 면역결핍·질환 모델", values: [["BALB/c nude", "마우스"], ["NOD/SCID", "마우스"], ["NSG", "마우스"], ["db/db", "마우스"], ["ob/ob", "마우스"], ["SHR", "랫드"], ["ZDF", "랫드"]] },
  { group: "비설치류", values: [["NZW", "토끼"], ["비글", "개"], ["괴팅겐", "미니피그"], ["유카탄", "미니피그"], ["시노몰구스", "원숭이"], ["레서스", "원숭이"], ["마모셋", "마모셋"], ["페럿", "페럿"]] },
];
const RODENT = new Set(["마우스", "랫드", "기니피그", "햄스터"]);

/** 계통을 고르면 종과 구분이 따라온다. 목록에 없으면 null */
export function strainInfo(strain: string): { group: string; species: string } | null {
  for (const g of STRAIN_GROUPS) for (const [s, sp] of g.values) if (s === strain) return { group: g.group, species: sp };
  return null;
}

export const DOSE_ROUTES: [string, string][] = [
  ["경구(강제)", "Oral gavage (PO)"], ["경구(식이 혼합)", "Dietary admixture (PO)"], ["경구(음수)", "Drinking water (PO)"], ["경구(캡슐)", "Oral capsule (PO)"],
  ["정맥(볼루스)", "Intravenous bolus (IV)"], ["정맥(지속 주입)", "Intravenous infusion (IV)"], ["피하", "Subcutaneous (SC)"], ["근육", "Intramuscular (IM)"],
  ["복강", "Intraperitoneal (IP)"], ["피내", "Intradermal (ID)"], ["경피·도포", "Dermal / Topical"], ["점안", "Ocular instillation"], ["유리체내", "Intravitreal (IVT)"],
  ["흡입(전신)", "Inhalation, whole-body"], ["흡입(비부)", "Inhalation, nose-only"], ["비강", "Intranasal (IN)"], ["기관내", "Intratracheal"], ["설하·구강", "Sublingual / Buccal"],
  ["직장", "Rectal (PR)"], ["질", "Intravaginal"], ["뇌내", "Intracerebral"], ["척수강내", "Intrathecal"], ["관절강내", "Intra-articular (IA)"], ["종양내", "Intratumoral"], ["이식", "Implantation"],
];

const SPECIES_ALL = ["마우스", "랫드", "기니피그", "햄스터", "토끼", "개", "미니피그", "원숭이", "마모셋", "페럿"];
/** 칸마다 단추가 넣어 둔 값 */
const BASE_VALS: Record<string, string[]> = {
  "animal.group": STRAIN_GROUPS.map((g) => g.group),
  "animal.species": SPECIES_ALL,
  "animal.strain": STRAIN_GROUPS.flatMap((g) => g.values.map((v) => v[0])),
  "animal.sex": ["수컷", "암컷"],
  "animal.supplier": [],
  "animal.weeks": ["3주", "4주", "5주", "6주", "7주", "8주", "9주", "10주", "12주", "16주", "노령(52주 이상)"],
  "housing.species": SPECIES_ALL,
  "housing.condition": ["일반", "SPF", "격리", "대사 케이지"],
  "model.method": ["화학 유발", "수술", "세포 접종", "면역 유발", "식이 유발", "유전자 모델"],
  "model.reagent": ["포함", "별도"],
  "dosing.route": DOSE_ROUTES.map(([k, e]) => `${k} ${e}`),
  "dosing.size": ["설치류", "비설치류"],
  "observe.item": ["체중", "사료 섭취량", "임상 점수", "종양 크기", "채혈", "부검", "장기 무게"],
  "molecular.method": ["ELISA", "Multiplex", "qPCR", "Western blot", "유세포 분석", "혈액학", "혈액생화학"],
  "molecular.matrix": ["혈청", "혈장", "전혈", "조직", "뇨", "분변"],
  "pathology.stain": ["H&E", "특수 염색", "IHC", "IF"],
  "pathology.reading": ["포함", "별도"],
  "imaging.item": ["IVIS", "micro-CT", "MRI", "초음파", "행동 평가", "인지 평가", "통증 평가"],
  "report.item": ["최종 보고서", "중간 보고", "번역", "통계 분석"],
  "report.lang": ["국문", "영문", "국영문"],
};

const c = (k: AnyCat, label: string, cols: [string, string][]): SheetCat => ({ k, label, cols: cols.map(([ck, l]) => ({ k: ck, label: l })) });
export const DEFAULT_SHEET: PriceSheet = {
  cats: [
    c("animal", "동물", [["group", "구분"], ["species", "종"], ["strain", "계통"], ["sex", "성별"], ["supplier", "공급 업체"], ["weeks", "주령"]]),
    c("housing", "사육", [["species", "종"], ["condition", "사육 조건"]]),
    c("model", "모델 유발", [["model", "모델"], ["method", "유발 방법"], ["reagent", "시약"]]),
    c("dosing", "투여", [["route", "경로"], ["size", "동물 구분"], ["again", "같은 날 2회째부터 (원)"]]),
    c("observe", "관찰·측정", [["item", "관찰 항목"], ["method", "방법"]]),
    c("molecular", "분자 분석", [["method", "분석법"], ["matrix", "검체"]]),
    c("pathology", "조직병리", [["stain", "염색"], ["organs", "장기 수"], ["reading", "판독"]]),
    c("imaging", "영상·행동", [["item", "장비·평가"], ["minutes", "1회 시간"]]),
    c("report", "보고서·기타", [["item", "종류"], ["lang", "언어"]]),
  ],
  vals: {},
  units: [],
};

const txt = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const list = (v: unknown, n: number, max: number) => [...new Set((Array.isArray(v) ? v : []).map((x) => txt(x, max)).filter(Boolean))].slice(0, n);

/** 저장된 모양 읽기·저장 전 정리. 빠진 처음 분류·칸은 뒤에 붙이고(지울 수 없음), 모르는 열쇠는 버린다 */
export function cleanSheet(v: unknown): PriceSheet {
  const o = obj(v);
  const base = new Map(DEFAULT_SHEET.cats.map((x) => [x.k as string, x]));
  const cats: SheetCat[] = [];
  const seen = new Set<string>();
  for (const r of (Array.isArray(o.cats) ? o.cats : []).slice(0, 60)) {
    const x = obj(r);
    const k = String(x.k ?? "");
    const b = base.get(k);
    if (seen.has(k) || (!b && !/^c_[a-z0-9]{1,20}$/.test(k))) continue;
    const label = txt(x.label, 30) || b?.label;
    if (!label) continue;
    seen.add(k);
    cats.push({ k: k as AnyCat, label, ...(x.hide === true && b ? { hide: true } : {}), ...(b ? {} : { own: true }), cols: cleanCols(x.cols, b?.cols ?? []) });
  }
  for (const b of DEFAULT_SHEET.cats) if (!seen.has(b.k)) cats.push(structuredClone(b));
  if (cats.every((x) => x.hide)) delete cats[0].hide;
  uniqueLabels(cats);
  const vals: SheetVals = {};
  const cols = new Set(cats.flatMap((x) => x.cols.map((y) => `${x.k}.${y.k}`)));
  for (const [k, r] of Object.entries(obj(o.vals))) {
    if (!cols.has(k)) continue;
    const def = BASE_VALS[k] ?? [];
    const hide = list(obj(r).hide, 100, 60).filter((x) => def.includes(x));
    const add = list(obj(r).add, 200, 60).filter((x) => !def.includes(x));
    if (hide.length || add.length) vals[k] = { hide, add };
  }
  const units = [...new Set((Array.isArray(o.units) ? o.units : []).map((x) => ownUnit(typeof x === "string" ? x.replace(/^u:/, "") : "")).filter((x): x is AnyUnit => !!x))].slice(0, 40);
  const mx: Record<string, Matrix> = {};
  for (const x of cats) {
    const m = obj(obj(o.mx)[x.k]);
    if (!Object.keys(m).length) continue;
    const pick = (k: string) => (cols.has(`${x.k}.${m[k]}`) && m[k] !== "again" ? String(m[k]) : "");
    const got = { tab: pick("tab"), r1: pick("r1"), r2: pick("r2"), c: pick("c") };
    const used = Object.values(got).filter(Boolean);
    if (got.r1 && got.c && new Set(used).size === used.length) mx[x.k] = got;
  }
  return { cats, vals, units, ...(Object.keys(mx).length ? { mx } : {}) };
}
/** 이름이 겹치면 뒤에 번호를 붙인다. 엑셀 시트와 머리줄은 이름으로 찾는다 */
function uniqueLabels(xs: { label: string }[]) {
  const seen = new Set<string>();
  for (const x of xs) {
    const stem = x.label;
    for (let n = 2; seen.has(x.label); n++) x.label = `${stem} ${n}`;
    seen.add(x.label);
  }
}
function cleanCols(v: unknown, base: SheetCol[]): SheetCol[] {
  const byK = new Map(base.map((x) => [x.k, x]));
  const out: SheetCol[] = [];
  const seen = new Set<string>();
  for (const r of (Array.isArray(v) ? v : []).slice(0, 30)) {
    const x = obj(r);
    const k = String(x.k ?? "");
    const b = byK.get(k);
    if (seen.has(k) || (!b && !/^f_[a-z0-9]{1,20}$/.test(k))) continue;
    const label = b?.label ?? txt(x.label, 30);
    if (!label) continue;
    seen.add(k);
    out.push({ k, label, ...(x.hide === true && b ? { hide: true } : {}), ...(b ? {} : { own: true }) });
  }
  for (const b of base) if (!seen.has(b.k)) out.push({ ...b });
  uniqueLabels(out);
  return out;
}

export function ownUnit(name: string): AnyUnit | null {
  const t = txt(name, 20);
  return t ? `u:${t}` : null;
}
/** 새 분류·칸의 열쇠 */
export const newKey = (p: "c_" | "f_"): string => `${p}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export const baseVals = (cat: string, col: string): string[] => BASE_VALS[`${cat}.${col}`] ?? [];
/** 그 칸에서 고를 수 있는 값 (숨긴 값은 뺀다) */
export function colVals(sheet: PriceSheet, cat: string, col: string): string[] {
  const s = sheet.vals[`${cat}.${col}`];
  return [...baseVals(cat, col).filter((v) => !s?.hide.includes(v)), ...(s?.add ?? [])];
}
export const catLabel = (sheet: PriceSheet, k: string): string => sheet.cats.find((x) => x.k === k)?.label ?? "보고서·기타";

/** 단가 줄의 구분·종을 계통에서 채운다 (예전 줄에는 구분이 없다) */
export function withGroup(attrs: Record<string, string>): Record<string, string> {
  if (attrs.group) return attrs;
  const g = strainInfo(attrs.strain ?? "")?.group ?? (attrs.species && !RODENT.has(attrs.species) ? "비설치류" : "");
  return g ? { ...attrs, group: g } : attrs;
}

/* ── 엑셀 ─────────────────────────────────────────── */

export type SheetRow = { category: string; name: string; attrs: Record<string, string>; unit: string; price: unknown };
/** 올린 엑셀에 있지만 단가표에 없는 것. 고른 것만 더한다 */
export type NewCond = { id: string; kind: "col" | "val" | "unit"; cat: string; label: string; col?: string };

/** 엑셀 시트 하나(첫 줄 머리)를 단가 줄로. 모르는 머리는 새 칸, 모르는 값·단위는 새 조건으로 모은다 */
export function readSheetRows(sheet: PriceSheet, sheetTitle: string, rows: (string | number)[][], unitByLabel: Map<string, AnyUnit>, /** 지금 줄들이 쓰는 값 (분류.칸.값) */ used: ReadonlySet<string> = new Set()): { rows: SheetRow[]; conds: NewCond[]; unknown: boolean } {
  const cat = sheet.cats.find((x) => x.label.replace(/[\\/?*[\]:]/g, " ") === sheetTitle.trim());
  if (!cat) return { rows: [], conds: [], unknown: true };
  const head = (rows[0] ?? []).map((x) => txt(String(x), 40));
  const conds = new Map<string, NewCond>();
  const cols = head.map((h, i) => (!i || h === "항목" || h === "단위" || h === "단가 (원)" || h === "메모" || !h ? null : cat.cols.find((x) => x.label === h)?.k ?? `new:${h}`));
  head.forEach((h, i) => { if (cols[i]?.startsWith("new:")) conds.set(`${cat.k}|col|${h}`, { id: `${cat.k}|col|${h}`, kind: "col", cat: cat.k, label: h }); });
  const at = (h: string) => head.indexOf(h);
  const out: SheetRow[] = [];
  for (const r of rows.slice(1)) {
    const cell = (i: number) => (i < 0 ? "" : txt(String(r[i] ?? ""), 120));
    const attrs: Record<string, string> = {};
    cols.forEach((k, i) => { const v = cell(i); if (k && v) attrs[k] = v; });
    const name = cell(0) || Object.values(attrs).join(" ").slice(0, 120);
    const price = r[at("단가 (원)")];
    if (!name && (price === undefined || price === "")) continue;
    const ul = cell(at("단위"));
    const unit = unitByLabel.get(ul) ?? ownUnit(ul) ?? "";
    if (ul && !unitByLabel.has(ul)) conds.set(`unit|${ul}`, { id: `unit|${ul}`, kind: "unit", cat: cat.k, label: ul });
    for (const [k, v] of Object.entries(attrs)) {
      if (k.startsWith("new:") || k === "again" || !baseVals(cat.k, k).length && !sheet.vals[`${cat.k}.${k}`]?.add.length && k !== "supplier") continue;
      const known = [...baseVals(cat.k, k), ...(sheet.vals[`${cat.k}.${k}`]?.add ?? [])];
      if (!known.includes(v) && !known.includes(`${v}주`) && !used.has(`${cat.k}.${k}.${v}`)) conds.set(`${cat.k}|${k}|${v}`, { id: `${cat.k}|${k}|${v}`, kind: "val", cat: cat.k, col: k, label: v });
    }
    out.push({ category: cat.k, name, attrs, unit, price });
  }
  return { rows: out, conds: [...conds.values()], unknown: false };
}

/** 고른 새 조건을 단가표 모양에 더하고, 줄의 임시 칸 열쇠를 진짜 열쇠로 바꾼다. 고르지 않은 새 칸의 값은 버린다 */
export function applyConds(sheet: PriceSheet, rows: SheetRow[], conds: NewCond[]): { sheet: PriceSheet; rows: SheetRow[] } {
  const next = structuredClone(sheet);
  const map = new Map<string, string>();
  for (const x of conds) {
    const cat = next.cats.find((y) => y.k === x.cat);
    if (x.kind === "col" && cat) { const k = newKey("f_"); cat.cols.push({ k, label: x.label, own: true }); map.set(`${x.cat}|new:${x.label}`, k); }
    else if (x.kind === "val" && x.col) { const id = `${x.cat}.${x.col}`; const s = (next.vals[id] ??= { hide: [], add: [] }); if (!s.add.includes(x.label)) s.add.push(x.label); }
    else if (x.kind === "unit") { const u = ownUnit(x.label); if (u && !next.units.includes(u)) next.units.push(u); }
  }
  return {
    sheet: next,
    rows: rows.map((r) => ({ ...r, attrs: Object.fromEntries(Object.entries(r.attrs).flatMap(([k, v]) => (k.startsWith("new:") ? (map.has(`${r.category}|${k}`) ? [[map.get(`${r.category}|${k}`)!, v]] : []) : [[k, v]]))) })),
  };
}

/* ── 행렬 입력 (시안 2번) ─────────────────────────────── */

const MATRIX: Record<string, Matrix> = { animal: { tab: "supplier", r1: "strain", r2: "sex", c: "weeks" }, dosing: { tab: "", r1: "route", r2: "", c: "size" } };
/** 행렬에 둘 수 있는 칸: 보이는 칸 중 고르는 값이 있는 것 */
export const matrixCols = (sheet: PriceSheet, cat: SheetCat): SheetCol[] => cat.cols.filter((x) => !x.hide && x.k !== "again" && (x.k === "supplier" || colVals(sheet, cat.k, x.k).length > 0));
/** 이 분류의 행렬 모양. 행과 열로 둘 칸이 둘이 안 되면 null */
export function matrixOf(sheet: PriceSheet, cat: SheetCat): Matrix | null {
  const ks = matrixCols(sheet, cat).map((x) => x.k), m = sheet.mx?.[cat.k] ?? MATRIX[cat.k];
  const ok = (k: string) => (ks.includes(k) ? k : "");
  if (m && ok(m.r1) && ok(m.c)) return { tab: ok(m.tab), r1: m.r1, r2: ok(m.r2), c: m.c };
  return ks.length < 2 ? null : { tab: "", r1: ks[0], r2: "", c: ks[1] };
}
/** 한 축에 놓을 값: 고르는 값 + 지금 단가가 쓰는 값. 값이 빈 단가가 있으면 빈 값도 놓는다 */
export function matrixVals(sheet: PriceSheet, cat: string, col: string, rows: { attrs: Record<string, string> }[]): string[] {
  if (!col) return [""];
  const known = colVals(sheet, cat, col), used = rows.map((r) => r.attrs[col] ?? "");
  const out = [...known, ...new Set(used.filter((v) => v && !known.includes(v)))];
  return used.includes("") || !out.length ? [...out, ""] : out;
}

/* ── 일괄 조정 (시안 7번) ────────────────────────────── */

/** 조정 %. 업체에 적으면 업체가, 없으면 분류가, 없으면 전체가 쓰인다 (겹쳐 곱하지 않는다) */
export type Adjust = { all: number | null; cats: Record<string, number>; suppliers: Record<string, number>; /** 반올림 단위 (원) */ unit: number };
export function adjustPct(a: Adjust, category: string, supplier: string): number | null {
  return (category === "animal" ? a.suppliers[supplier] : undefined) ?? a.cats[category] ?? a.all;
}
/** 반올림해서 0원이 되면 1원 단위로 맞춘다 */
export function adjustPrice(price: number, pct: number, unit: number): number {
  const v = Math.round(price * (100 + pct)) / 100;
  return Math.round(v / unit) * unit || Math.round(v);
}

/* ── 투여 횟수 용어 ────────────────────────────────── */

/** [용어, 뜻, 기간(일) → 총 회수, 하루 회수] */
export const FREQ: [string, string, (d: number) => number, number][] = [
  ["qd", "1일 1회", (d) => d, 1], ["bid", "1일 2회", (d) => 2 * d, 2], ["tid", "1일 3회", (d) => 3 * d, 3], ["qid", "1일 4회", (d) => 4 * d, 4],
  ["qod", "격일", (d) => Math.ceil(d / 2), 1], ["qw", "주 1회", (d) => Math.ceil(d / 7), 1],
  ["biw", "주 2회", (d) => Math.floor(d / 7) * 2 + Math.min(2, d % 7), 1], ["tiw", "주 3회", (d) => Math.floor(d / 7) * 3 + Math.min(3, Math.ceil((d % 7) / 2)), 1],
  ["q2w", "2주 1회", (d) => Math.ceil(d / 14), 1], ["single", "단회", (d) => (d > 0 ? 1 : 0), 1],
];
/** 용어와 기간 → 총 회수와 그중 같은 날 2회째 이후 회수. 모르는 용어면 null */
export function freqCount(term: string, days: number): { times: number; again: number } | null {
  const f = FREQ.find((x) => x[0] === term.trim().toLowerCase());
  if (!f || !Number.isInteger(days) || days < 1 || days > 1000) return null;
  const times = f[2](days);
  return { times, again: f[3] > 1 ? times - days : 0 };
}
