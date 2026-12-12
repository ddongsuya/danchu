import { describe, expect, it } from "vitest";
import { applyToTest, cleanRule, describeRule, evaluate, matches, testWeeks, type BpRule, type BpTest } from "@/lib/blueprint";
import { EXAMPLE_RULES } from "@/lib/blueprint-examples";

// 가상의 견적서 시험 (어느 기관의 실제 값도 아니다)
let n = 0;
function t(itemKey: string, cond: Partial<BpTest["cond"]> = {}, groups = 4): BpTest {
  const [category, item] = itemKey.split("::");
  return {
    uid: `t${++n}`, itemKey, category, item,
    cond: { species: "SD 랫드", route: "경구", dosing: "", glp: "GLP", ...cond },
    evals: [{ name: "일반증상", on: true, base: true }],
    groups: Array.from({ length: groups }, (_, i) => ({ id: `g${i}`, label: `G${i + 1}`, dose: "", m: 10, f: 10, rm: 0, rf: 0 })),
    extras: [],
  };
}
const R4 = "일반독성::반복투여 4주";
const R13 = "일반독성::반복투여 13주";
const DRF4 = "일반독성::용량결정(DRF) 4주";
const SINGLE = "일반독성::단회(급성)투여독성";
const AMES = "유전독성::복귀돌연변이(Ames, TG 471)";
const CA = "유전독성::염색체이상 in vitro(TG 473)";
const MN = "유전독성::소핵 in vivo(마우스)";
const hitsOf = (tests: BpTest[], rules: BpRule[] = EXAMPLE_RULES) => evaluate(rules, tests).map((h) => `${h.ruleId}:${h.action.type}${h.done ? "(done)" : ""}`);

describe("투여 주수", () => {
  it("시험 조건의 투여 기간을 먼저, 없으면 시험 이름에서", () => {
    expect(testWeeks(t(R13))).toBe(13);
    expect(testWeeks(t(R4, { dosing: "28일" }))).toBe(4);
    expect(testWeeks(t(SINGLE))).toBeNull();
  });
});

describe("예시 규칙 6개", () => {
  it("1. 반복투여 4주면 TK 병행 제안 (회복군·DRF 제안은 13주 기준이라 없음)", () => {
    expect(hitsOf([t(R4)])).toEqual(["ex-tk:eval"]);
  });
  it("2. 반복투여 13주면 TK·회복군·DRF", () => {
    expect(hitsOf([t(R13)])).toEqual(["ex-tk:eval", "ex-recovery:recovery", "ex-drf:test"]);
  });
  it("3. 비글 반복투여는 심전도·안과검사 둘 다", () => {
    const h = evaluate(EXAMPLE_RULES, [t(R4, { species: "비글" })]).filter((x) => x.ruleId === "ex-beagle");
    expect(h.map((x) => (x.action.type === "eval" ? x.action.name : ""))).toEqual(["심전도", "안과검사"]);
    expect(h.every((x) => x.mode === "auto")).toBe(true);
  });
  it("4. DRF 가 이미 견적서에 있으면 done", () => {
    expect(hitsOf([t(DRF4), t(R13)])).toContain("ex-drf:test(done)");
  });
  it("5. 정맥 투여면 투여 비용 줄. 단회 독성에도 걸린다 (대분류 조건)", () => {
    expect(hitsOf([t(SINGLE, { route: "정맥(IV)" })])).toEqual(["ex-iv:line"]);
    expect(hitsOf([t(SINGLE, { route: "경구" })])).toEqual([]);
  });
  it("6. 유전독성 3종이 다 있을 때만 묶음 할인, 한 번만", () => {
    expect(hitsOf([t(AMES, {}, 0), t(CA, {}, 0), t(MN)])).toEqual(["ex-genotox:line"]);
    expect(hitsOf([t(AMES, {}, 0), t(CA, {}, 0)])).toEqual([]);
  });
});

describe("대입 규칙", () => {
  it("켜진 규칙만 쓴다", () => {
    const off = EXAMPLE_RULES.map((r) => ({ ...r, status: r.id === "ex-tk" ? ("draft" as const) : r.status }));
    expect(hitsOf([t(R4)], off)).toEqual([]);
  });
  it("다른 시험 추가는 여러 시험이 일으켜도 한 번", () => {
    expect(hitsOf([t(R13), t(R13, { species: "비글" })]).filter((x) => x.startsWith("ex-drf"))).toEqual(["ex-drf:test"]);
  });
  it("자기 자신을 추가하라는 규칙은 내지 않는다", () => {
    const self: BpRule = { id: "s", when: { items: [R13] }, do: [{ type: "test", itemKey: R13 }], mode: "suggest", status: "on", origin: "manual" };
    expect(evaluate([self], [t(R13)])).toEqual([]);
  });
  it("군이 없는 시험에는 회복군을 내지 않는다", () => {
    const r: BpRule = { id: "r", when: { category: "유전독성" }, do: [{ type: "recovery", groups: "all", perSex: 5 }], mode: "auto", status: "on", origin: "manual" };
    expect(evaluate([r], [t(AMES, {}, 0)])).toEqual([]);
  });
  it("sort 순서를 지킨다", () => {
    const a: BpRule = { id: "a", sort: 2, when: { match: "반복투여" }, do: [{ type: "eval", name: "A" }], mode: "suggest", status: "on", origin: "manual" };
    const b: BpRule = { ...a, id: "b", sort: 1, do: [{ type: "eval", name: "B" }] };
    expect(evaluate([a, b], [t(R4)]).map((h) => h.ruleId)).toEqual(["b", "a"]);
  });
  it("시험을 고르는 칸이 없는 조건은 아무 시험에도 맞지 않는다", () => {
    expect(matches({ minWeeks: 1 }, t(R4), new Set())).toBe(false);
  });
  it("GLP 조건은 비GLP 표기도 알아본다", () => {
    expect(matches({ match: "반복투여", glp: "Non-GLP" }, t(R4, { glp: "Non-GLP" }), new Set())).toBe(true);
    expect(matches({ match: "반복투여", glp: "Non-GLP" }, t(R4), new Set())).toBe(false);
  });
});

describe("시험에 넣기", () => {
  const id = () => "x1";
  it("평가항목을 켜서 넣고, 금액이 있으면 같은 이름의 비용 줄", () => {
    const out = applyToTest(t(R4), { type: "eval", name: "TK 병행", amount: 3_000_000 }, id);
    expect(out.evals.at(-1)).toEqual({ name: "TK 병행", on: true, base: false });
    expect(out.extras).toEqual([{ id: "x1", label: "TK 병행", amount: 3_000_000 }]);
  });
  it("꺼져 있던 평가항목은 켜기만", () => {
    const base = { ...t(R4), evals: [{ name: "TK 병행", on: false, base: false, rateId: "r1" }] };
    const out = applyToTest(base, { type: "eval", name: "TK 병행", amount: 3_000_000 }, id);
    expect(out.evals).toEqual([{ name: "TK 병행", on: true, base: false, rateId: "r1" }]);
    expect(out.extras).toEqual([]);
  });
  it("회복군은 대조군·고용량군(첫 군과 마지막 군)에만, 이미 있는 군은 그대로", () => {
    const out = applyToTest(t(R13), { type: "recovery", groups: "ctrl_high", perSex: 5 }, id);
    expect(out.groups.map((g) => g.rm)).toEqual([5, 0, 0, 5]);
  });
  it("다시 넣어도 바뀌지 않는다 (두 번 눌러도 한 번)", () => {
    const once = applyToTest(t(R4), { type: "line", label: "정맥 투여", amount: 2_000_000 }, id);
    expect(applyToTest(once, { type: "line", label: "정맥 투여", amount: 2_000_000 }, id)).toBe(once);
  });
  it("넣은 뒤에는 done 으로 보인다", () => {
    const tk = EXAMPLE_RULES[0];
    const after = applyToTest(t(R4), tk.do[0], id);
    expect(evaluate([tk], [after])[0].done).toBe(true);
  });
});

describe("문장", () => {
  it("규칙을 한 줄로", () => {
    expect(describeRule(EXAMPLE_RULES[0])).toBe("반복투여 · 일반독성 · 4주 이상이면 평가항목 TK 병행 추가 (제안)");
    expect(describeRule(EXAMPLE_RULES[5])).toBe("복귀돌연변이(Ames, TG 471) · 염색체이상 in vitro(TG 473), 소핵 in vivo(마우스)와 함께이면 비용 줄 유전독성 3종 묶음 할인 -2,000,000원 (기본 포함)");
  });
  it("문장에 긴 대시가 없다", () => {
    for (const r of EXAMPLE_RULES) expect(/[—–]/.test(describeRule(r))).toBe(false);
  });
});

describe("받은 규칙 다듬기", () => {
  it("예시 규칙은 그대로 통과한다 (id 는 uuid 가 아니라 빠진다)", () => {
    for (const r of EXAMPLE_RULES) {
      const c = cleanRule(r);
      expect(c?.when).toEqual(r.when);
      expect(c?.do).toEqual(r.do);
      expect(c?.id).toBeUndefined();
    }
  });
  it("시험 조건이 없거나 하는 일이 없으면 받지 않는다", () => {
    expect(cleanRule({ when: { minWeeks: 4 }, do: [{ type: "eval", name: "TK" }] })).toBeNull();
    expect(cleanRule({ when: { match: "반복" }, do: [{ type: "nope" }] })).toBeNull();
    expect(cleanRule({ when: { match: "반복", minWeeks: 13, maxWeeks: 4 }, do: [{ type: "eval", name: "TK" }] })).toBeNull();
  });
  it("모르는 값은 안전한 기본으로: 상태 초안, 방식 제안", () => {
    const c = cleanRule({ when: { match: "반복" }, do: [{ type: "eval", name: "TK" }], status: "yes", mode: "always", origin: "x" });
    expect(c?.status).toBe("draft");
    expect(c?.mode).toBe("suggest");
    expect(c?.origin).toBe("manual");
  });
  it("하는 일은 5개까지, 금액은 범위 안으로, 0원 비용 줄은 버린다", () => {
    const acts = Array.from({ length: 8 }, (_, i) => ({ type: "eval", name: `E${i}` }));
    expect(cleanRule({ when: { match: "반복" }, do: acts })?.do).toHaveLength(5);
    expect(cleanRule({ when: { match: "반복" }, do: [{ type: "line", label: "L", amount: 1e15 }] })?.do).toEqual([{ type: "line", label: "L", amount: 10_000_000_000 }]);
    expect(cleanRule({ when: { match: "반복" }, do: [{ type: "line", label: "L", amount: 0 }] })).toBeNull();
  });
  it("근거는 본 횟수가 전체보다 많으면 버린다", () => {
    expect(cleanRule({ when: { match: "반복" }, do: [{ type: "eval", name: "TK" }], evidence: { seen: 6, total: 5 } })?.evidence).toBeNull();
    expect(cleanRule({ when: { match: "반복" }, do: [{ type: "eval", name: "TK" }], evidence: { seen: 4, total: 5, files: ["a.pdf"] } })?.evidence).toEqual({ seen: 4, total: 5, files: ["a.pdf"] });
  });
  it("글자 속 제어 문자는 지운다", () => {
    expect(cleanRule({ when: { match: "반복\u0000투여" }, do: [{ type: "eval", name: "TK" }] })?.when.match).toBe("반복 투여");
  });
});
