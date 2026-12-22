import { describe, expect, it } from "vitest";
import { blankTest, type DocTest } from "@/lib/quote-doc";
import { mergeRound2 } from "@/lib/quote-round2";

let k = 0;
const t = (seq: number, item: string, price: number, p: Partial<DocTest> = {}): DocTest => {
  const b = blankTest(item, "tox");
  return { ...b, uid: `u${++k}`, rfqSeq: seq, itemKey: item, std: { ...b.std, price }, groups: [], ...p };
};
/** 1차 조건·2차 조건으로 따로 만든 같은 시험은 uid 만 다르다 */
const again = (x: DocTest, p: Partial<DocTest> = {}): DocTest => ({ ...x, uid: `u${++k}`, ...p });

describe("2차 견적: 달라진 줄만 다시 계산", () => {
  const rep = t(1, "반복투여 4주", 30);
  const rec2 = t(1, "회복시험", 4, { role: "recovery", partOf: rep.uid, title: "회복시험 2주" });
  const ames = t(2, "Ames", 6);
  const before = [rep, rec2, ames];

  it("달라지지 않은 줄은 1차에서 고친 값을 그대로 둔다", () => {
    const cur = [{ ...rep, std: { ...rep.std, price: 33 } }, rec2, ames];
    const r = mergeRound2(cur, before, before.map((x) => again(x)));
    expect(r.changed).toBe(0);
    expect(r.tests).toEqual(cur);
  });
  it("회복 기간이 바뀌면 회복시험 줄만 바뀌고 본시험에 이어 붙어 있다", () => {
    const rep2 = again(rep);
    const rec4 = again(rec2, { partOf: rep2.uid, title: "회복시험 4주", std: { ...rec2.std, price: 8 } });
    const r = mergeRound2(before, before, [rep2, rec4, again(ames)]);
    expect(r.changed).toBe(1);
    expect(r.tests.map((x) => [x.title, x.std.price])).toEqual([[rep.title, 30], ["회복시험 4주", 8], [ames.title, 6]]);
    expect(r.tests[1].uid).toBe(rec2.uid);
    expect(r.tests[1].partOf).toBe(rep.uid);
  });
  it("회복을 빼면 줄이 빠지고, TK를 더하면 본시험 뒤에 붙는다", () => {
    const rep2 = again(rep);
    const tk = t(1, "TK", 9, { role: "tk", partOf: rep2.uid, title: "TK" });
    const r = mergeRound2(before, before, [rep2, tk, again(ames)]);
    expect(r.tests.map((x) => x.title)).toEqual([rep.title, "TK", ames.title]);
    expect(r.tests[1].partOf).toBe(rep.uid);
  });
  it("기관이 1차에서 뺀 줄은 되살리지 않고, 직접 넣은 줄은 남긴다", () => {
    const own = t(9, "직접 넣은 시험", 1);
    const r = mergeRound2([rep, rec2, own], before, before.map((x) => again(x)));
    expect(r.tests.map((x) => x.title)).toEqual([rep.title, rec2.title, own.title]);
  });
});
