/**
 * 2차 견적 (2026-12-03 사용자 결정: 1차 견적서를 이어받아 바뀐 줄만 표준·단가표로 다시 계산한다).
 * 1차 조건으로 만든 시험(before)과 2차 조건으로 만든 시험(after)을 견주어 달라진 줄만 지금 견적서(cur)에 옮긴다.
 * 달라지지 않은 줄은 기관이 1차에서 고친 값까지 그대로 둔다. 이 파일은 DB·화면을 모른다.
 */
import type { DocTest } from "./quote-doc";

/** 같은 요청 줄의 같은 시험. 회복시험은 기간이 바뀌어도 같은 자리로 본다 */
const place = (t: DocTest) => `${t.rfqSeq ?? "-"}|${t.role ?? "main"}|${t.itemKey}`;
/** 판마다 새로 붙는 id 를 뺀 내용 */
const body = (t: DocTest) => JSON.stringify(t, (k, v) => (k === "uid" || k === "id" || k === "partOf" ? undefined : v));

export function mergeRound2(cur: readonly DocTest[], before: readonly DocTest[], after: readonly DocTest[]): { tests: DocTest[]; changed: number } {
  const was = new Map(before.map((t) => [place(t), t]));
  const now = new Map(after.map((t) => [place(t), t]));
  const uidOf = new Map(after.map((t) => [t.uid, cur.find((c) => place(c) === place(t))?.uid ?? t.uid]));
  const rebase = (t: DocTest): DocTest => ({ ...t, uid: uidOf.get(t.uid) ?? t.uid, ...(t.partOf ? { partOf: uidOf.get(t.partOf) ?? t.partOf } : {}) });
  const moved = (k: string) => { const a = was.get(k); const b = now.get(k); return !a || !b ? a !== b : body(a) !== body(b); };
  const have = new Set(cur.map(place));
  let changed = 0;

  const tests = cur.flatMap((t) => {
    const k = place(t);
    // 기관이 1차에서 직접 넣은 시험은 요청 조건과 상관없이 둔다
    if (!moved(k)) return [t];
    changed++;
    const next = now.get(k);
    return next ? [rebase(next)] : [];
  });
  // 새로 붙은 줄은 본시험과 그 줄들 뒤에 둔다. 본시험이 없으면 맨 끝
  for (const t of after) {
    const k = place(t);
    // 1차에도 있던 줄인데 견적서에 없으면 기관이 뺀 것이다
    if (have.has(k) || was.has(k)) continue;
    changed++;
    const row = rebase(t);
    const at = row.partOf ? tests.findLastIndex((x) => x.uid === row.partOf || x.partOf === row.partOf) : -1;
    if (at < 0) tests.push(row); else tests.splice(at + 1, 0, row);
  }
  return { tests, changed };
}
