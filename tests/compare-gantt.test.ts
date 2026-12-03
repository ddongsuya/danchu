import { describe, expect, it } from "vitest";
import { ganttRows } from "@/lib/compare-report";

describe("ganttRows (비교 보고서 전체 일정 간트)", () => {
  it("가장 빠른 착수일을 0주로 두고 기관마다 시작 주와 기간을 낸다", () => {
    const g = ganttRows([
      { id: "a", name: "A", start: "2027-08-02", weeks: 20 },
      { id: "b", name: "B", start: "2027-08-16", weeks: 22 },
      { id: "c", name: "C", start: null, weeks: 24 },
    ]);
    expect(g.rows.map((r) => [r.from, r.weeks])).toEqual([[0, 20], [2, 22], [0, 24]]);
    expect(g.span).toBe(24);
    expect(g.ends[0]).toBe("2027년 8월");
  });

  it("착수일이 하나도 없으면 눈금은 착수 · n주, 기간이 없으면 막대 없음", () => {
    const g = ganttRows([{ id: "a", name: "A", start: null, weeks: 6 }, { id: "b", name: "B", start: null, weeks: null }]);
    expect(g.ends).toEqual(["착수", "6주"]);
    expect(g.rows[1].weeks).toBeNull();
  });
});
