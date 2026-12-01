/**
 * 비교 보고서의 분석 숫자 (2026-10-29 대표 지시: 비교견적표 → 금액·기간·항목 분석 → 시험 설명과 근거).
 * 기관이 낸 값만 계산한다. 단추가 기준값·적정가를 정하거나 순위를 매기지 않는다 (CLAUDE.md "단추는 중립").
 */

export type ReportItem = { seq: number; avail: string; amount: number | null; weeks: number | null };
export type ReportCol = { id: string; name: string; total: number; weeks: number; final?: number | null; items: ReportItem[] };
export type ReportRow = { seq: number; name: string; category: string };

/** 기관의 전체 기간: 일정표(최종보고서까지)가 있으면 그것, 없으면 가장 긴 항목 기간 */
export const spanOf = (c: ReportCol) => c.final ?? (c.weeks || null);

const AVAIL_ORDER = ["가능", "조건부 가능", "불가"];
/** 기관이 그 항목에 답한 상태. 행이 없으면 "회신 없음" */
export function availOf(c: ReportCol, seq: number): string {
  const it = c.items.find((i) => i.seq === seq);
  if (!it) return "회신 없음";
  return AVAIL_ORDER.includes(it.avail) ? it.avail : it.avail || "가능";
}

export function range(vals: (number | null | undefined)[]): { min: number; max: number } | null {
  const v = vals.filter((x): x is number => typeof x === "number" && x > 0);
  if (!v.length) return null;
  return { min: Math.min(...v), max: Math.max(...v) };
}

/** 기관끼리 다르게 답한 항목: 가능 여부가 다르거나, 둘 이상이 낸 기간이 다르다 */
export function differingRows(cols: ReportCol[], rows: ReportRow[]): { row: ReportRow; avail: boolean; weeks: boolean }[] {
  if (cols.length < 2) return [];
  return rows.flatMap((row) => {
    const av = new Set(cols.map((c) => availOf(c, row.seq)));
    const wk = new Set(cols.map((c) => c.items.find((i) => i.seq === row.seq)?.weeks).filter((w): w is number => typeof w === "number" && w > 0));
    const avail = av.size > 1;
    const weeks = wk.size > 1;
    return avail || weeks ? [{ row, avail, weeks }] : [];
  });
}

/** 모든 기관이 불가로 답한 항목 */
export function unavailableEverywhere(cols: ReportCol[], rows: ReportRow[]): ReportRow[] {
  if (!cols.length) return [];
  return rows.filter((r) => cols.every((c) => availOf(c, r.seq) === "불가"));
}

/** 금액 차이가 가장 큰 항목 (둘 이상의 기관이 금액을 낸 항목 중 최고/최저 비율이 가장 큰 것) */
export function widestItem(cols: ReportCol[], rows: ReportRow[]): { row: ReportRow; values: { name: string; amount: number; weeks: number | null }[] } | null {
  let best: { row: ReportRow; ratio: number; values: { name: string; amount: number; weeks: number | null }[] } | null = null;
  for (const row of rows) {
    const values = cols.flatMap((c) => {
      const it = c.items.find((i) => i.seq === row.seq);
      return it && it.avail !== "불가" && typeof it.amount === "number" && it.amount > 0 ? [{ name: c.name, amount: it.amount, weeks: it.weeks }] : [];
    });
    if (values.length < 2) continue;
    const amounts = values.map((v) => v.amount);
    const ratio = Math.max(...amounts) / Math.min(...amounts);
    if (ratio > 1 && (!best || ratio > best.ratio)) best = { row, ratio, values };
  }
  return best ? { row: best.row, values: best.values } : null;
}

/** 기관마다 금액이 가장 큰 분야와 그 비중 (항목 금액 합 기준, 0~1) */
export function topCategoryShare(c: ReportCol, rows: ReportRow[]): { category: string; share: number } | null {
  const by = new Map<string, number>();
  let sum = 0;
  for (const it of c.items) {
    if (it.avail === "불가" || typeof it.amount !== "number" || it.amount <= 0) continue;
    const cat = rows.find((r) => r.seq === it.seq)?.category ?? "기타";
    by.set(cat, (by.get(cat) ?? 0) + it.amount);
    sum += it.amount;
  }
  if (!sum) return null;
  const [category, v] = [...by.entries()].sort((a, b) => b[1] - a[1])[0];
  return { category, share: v / sum };
}

/** 모든 기관의 항목 금액을 합쳤을 때 금액이 가장 큰 분야 (금액·기간 탭 숫자 칸). 금액이 하나도 없으면 null */
export function topCategoryAll(cols: ReportCol[], rows: ReportRow[]): string | null {
  const by = new Map<string, number>();
  for (const c of cols) for (const it of c.items) {
    if (it.avail === "불가" || typeof it.amount !== "number" || it.amount <= 0) continue;
    const cat = rows.find((r) => r.seq === it.seq)?.category ?? "기타";
    by.set(cat, (by.get(cat) ?? 0) + it.amount);
  }
  const top = [...by.entries()].sort((a, b) => b[1] - a[1])[0];
  return top ? top[0] : null;
}

/**
 * 비교 보고서 "전체 일정" 간트 (시안 r-compare-sum). 착수 가능일이 가장 빠른 기관을 0주로 두고,
 * 기관마다 [시작 주, 기간 주]. 착수 가능일을 안 적은 기관은 0주에서 시작한다. 기간을 안 적은 기관은 막대 없이 null.
 * 눈금 양 끝: 착수일이 있으면 "2027년 8월" · 끝 달, 없으면 "착수" · "n주".
 */
export type GanttRow = { id: string; name: string; from: number; weeks: number | null };
export function ganttRows(cols: { id: string; name: string; start: string | null; weeks: number | null }[]): { rows: GanttRow[]; span: number; ends: [string, string] } {
  const DAY = 864e5;
  const t = (s: string) => Date.parse(`${s.slice(0, 10)}T00:00:00Z`);
  const starts = cols.map((c) => c.start).filter((s): s is string => !!s && !Number.isNaN(t(s)));
  const base = starts.length ? Math.min(...starts.map(t)) : null;
  const rows = cols.map((c) => ({ id: c.id, name: c.name, from: base != null && c.start && !Number.isNaN(t(c.start)) ? Math.round((t(c.start) - base) / (7 * DAY)) : 0, weeks: c.weeks && c.weeks > 0 ? c.weeks : null }));
  const span = Math.max(1, ...rows.map((r) => r.from + (r.weeks ?? 0)));
  const ym = (ms: number) => { const d = new Date(ms); return `${d.getUTCFullYear()}년 ${d.getUTCMonth() + 1}월`; };
  const ends: [string, string] = base != null ? [ym(base), ym(base + span * 7 * DAY)] : ["착수", `${span}주`];
  return { rows, span, ends };
}
