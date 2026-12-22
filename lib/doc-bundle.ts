/**
 * 견적서에 담는 묶음 금액 (0061). 견적서 계산이 같이 쓰므로 묶음 구성(lib/bundles)과 나눠 둔다.
 */
const strs = (v: unknown) => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === "string" && !!x))].slice(0, 60).map((x) => x.slice(0, 60)) : []);
const int = (v: unknown, max: number) => { const n = v == null || v === "" ? NaN : Number(v); return Number.isFinite(n) && n >= 0 ? Math.min(max, Math.round(n)) : null; };

/** 견적서에 담는 묶음 금액 (합계 방식이면 담지 않는다). uids: 묶음 금액에 든 시험. 검체 수로 계산하는 시험은 따로 더한다 */
export type DocBundle = { name: string; mode: "rate" | "fix"; value: number; uids: string[] };
/** 묶음 때문에 빼는 금액. 고정가는 묶음 시험이 모두 있고 합계가 고정가보다 클 때만 */
export function bundleCut(b: DocBundle | null | undefined, totals: readonly { uid: string; total: number }[]): number {
  if (!b) return 0;
  const mine = totals.filter((t) => b.uids.includes(t.uid));
  const sum = mine.reduce((a, t) => a + t.total, 0);
  if (b.mode === "rate") return Math.floor((sum * b.value) / 100);
  return mine.length === b.uids.length ? Math.max(0, sum - b.value) : 0;
}
export function cleanDocBundle(v: unknown): DocBundle | null {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const value = int(o.value, o.mode === "rate" ? 100 : 99_999_999_999), uids = strs(o.uids);
  return (o.mode === "rate" || o.mode === "fix") && value != null && uids.length ? { name: typeof o.name === "string" ? o.name.slice(0, 80) : "", mode: o.mode, value, uids } : null;
}
