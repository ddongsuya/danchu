import { describe, expect, it } from "vitest";
import { testFromCatalog, type DocData, type DocTest, type Rate } from "@/lib/quote-doc";
import { docNoFile, docNoText, revDiff, revLock } from "@/lib/quote-revs";
import type { CatalogRow } from "@/lib/catalog";

// 계산 확인용 가상의 값 (어느 기관의 실제 단가도 아니다)
const row = {
  id: "00000000-0000-0000-0000-000000000019",
  item_key: "tox.single",
  category: "일반독성",
  item: "단회투여 독성",
  available: true,
  glp: "GLP",
  species: ["SD rat"],
  route: "경구",
  method: "식약처 독성시험기준",
  groups_ctrl: 1,
  groups_test: 3,
  per_sex: 5,
  recovery_weeks: 0,
  recovery_per_sex: 0,
  dosing: "1회",
  weeks: 6,
  includes: [],
  options: [],
  unit: "total",
  price_min: null,
  price_max: null,
  extra: {},
  note: null,
  last_amount: null,
  last_weeks: null,
  last_quoted_at: null,
  std_price: 10_000_000,
} as unknown as CatalogRow;
const rates: Rate[] = [];
const doc = (tests: DocTest[], discount = 0): DocData =>
  ({ tests, visible: { perTest: true, adjust: true, formula: false }, discount, terms: { pay: "", extra: "", note: "" }, glp: "", rules: null });
const priced = (t: DocTest, price: number, title?: string): DocTest => ({ ...t, ...(title ? { title } : {}), std: { ...t.std, price } });

describe("판 번호 표기", () => {
  it("처음 판은 견적번호만", () => {
    expect(docNoText({ docNo: "Q-2612-003", rev: 0 })).toBe("Q-2612-003");
    expect(docNoText({ docNo: "Q-2612-003" })).toBe("Q-2612-003");
    expect(docNoFile({ docNo: "Q-2612-003" })).toBe("Q-2612-003");
  });
  it("수정본은 Rev 를 붙인다", () => {
    expect(docNoText({ docNo: "Q-2612-003", rev: 2 })).toBe("Q-2612-003 Rev.2");
    expect(docNoFile({ docNo: "Q-2612-003", rev: 2 })).toBe("Q-2612-003_Rev2");
  });
});

describe("잠금", () => {
  const base = { rev: 0, revAt: null, sentAt: null, sentRev: null, submittedAt: null };
  it("보내지도 제출하지도 않았으면 고칠 수 있다", () => {
    expect(revLock(base)).toBeNull();
  });
  it("보낸 날이 지금 판을 가리키면 잠긴다", () => {
    expect(revLock({ ...base, sentAt: "2026-12-02T00:00:00Z", sentRev: 0 })).toBe("sent");
    // 0056 전 행: sent_rev 가 비어 있으면 처음 판을 보낸 것
    expect(revLock({ ...base, sentAt: "2026-12-02T00:00:00Z" })).toBe("sent");
  });
  it("수정본을 만들면 보낸 판만 잠기고 새 판은 풀린다", () => {
    expect(revLock({ ...base, rev: 1, revAt: "2026-12-05T00:00:00Z", sentAt: "2026-12-02T00:00:00Z", sentRev: 0 })).toBeNull();
  });
  it("닫힌 회신에 제출한 판은 잠기고, 제출 뒤에 만든 수정본은 풀린다", () => {
    expect(revLock({ ...base, submittedAt: "2026-12-03T00:00:00Z" })).toBe("submitted");
    expect(revLock({ ...base, rev: 1, revAt: "2026-12-04T00:00:00Z", submittedAt: "2026-12-03T00:00:00Z" })).toBeNull();
    expect(revLock({ ...base, rev: 1, revAt: "2026-12-02T00:00:00Z", submittedAt: "2026-12-03T00:00:00Z" })).toBe("submitted");
  });
});

describe("이전 판과 비교", () => {
  const a = testFromCatalog(row, rates);
  const b = { ...testFromCatalog(row, rates), title: "반복투여 독성" };
  it("같으면 바뀐 줄이 없다", () => {
    const d = revDiff(doc([a]), doc([a]));
    expect(d.rows).toEqual([]);
    expect(d.discount).toBeNull();
    expect(d.before).toBe(d.after);
  });
  it("금액이 바뀐 시험과 공급가액 차이", () => {
    const d = revDiff(doc([a, b]), doc([priced(a, 9_000_000), b]));
    expect(d.rows).toHaveLength(1);
    expect(d.rows[0]).toMatchObject({ key: a.uid, before: 10_000_000, after: 9_000_000 });
    expect(d.before - d.after).toBe(1_000_000);
  });
  it("더한 시험과 뺀 시험", () => {
    const d = revDiff(doc([a]), doc([b]));
    expect(d.rows).toContainEqual({ key: b.uid, title: "반복투여 독성", before: null, after: 10_000_000 });
    expect(d.rows).toContainEqual({ key: a.uid, title: a.title, before: 10_000_000, after: null });
  });
  it("할인이 바뀌면 따로 보여 준다", () => {
    const d = revDiff(doc([a]), doc([a], 500_000));
    expect(d.rows).toEqual([]);
    expect(d.discount).toEqual({ before: 0, after: 500_000 });
    expect(d.before - d.after).toBe(500_000);
  });
});
