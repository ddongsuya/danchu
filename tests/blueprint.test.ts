import { describe, expect, it } from "vitest";
import { acceptDraft, applyToTest, bpOptions, cleanRule, evidenceLabel, describeRule, evaluate, hitLabel, matches, applyAutoRules, pendingChips, testWeeks, withAuto, type BpRule, type BpTest } from "@/lib/blueprint";
import { EXAMPLE_RULES } from "@/lib/blueprint-examples";
import { SAMPLE_DRAFTS, SAMPLE_FILES } from "@/lib/blueprint-import-sample";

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
  it("회복시험은 별도 표준: 본시험 군은 그대로, 붙은 줄이 있으면 끝난 일", () => {
    const host = t(R13), rec = { type: "recovery", groups: "ctrl_high", perSex: 5 } as const;
    expect(applyToTest(host, rec, id)).toBe(host);
    const rule: BpRule = { id: "r", when: { match: "반복투여" }, do: [rec], mode: "auto", status: "on", origin: "manual" };
    expect(evaluate([rule], [host]).map((h) => h.done)).toEqual([false]);
    const line = { ...t(R4), uid: "rec", item: "회복시험", itemKey: "일반독성::회복시험", partOf: host.uid, role: "recovery" as const };
    expect(evaluate([rule], [host, line]).map((h) => h.done)).toEqual([true]);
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

describe("견적서 편집기 칩과 기본 포함", () => {
  let k = 0;
  const id = () => `n${++k}`;
  it("칩 글자", () => {
    expect(hitLabel({ type: "eval", name: "TK 병행" })).toBe("TK 병행 추가");
    expect(hitLabel({ type: "test", itemKey: DRF4, before: true })).toBe("용량결정(DRF) 4주 앞에 추가");
    expect(hitLabel({ type: "recovery", groups: "ctrl_high", perSex: 5 })).toContain("대조군·고용량군 성별 5마리");
  });
  it("시험을 넣을 때 기본 포함 규칙만 바로 들어가고, 다른 시험 추가와 제안은 칩으로 남는다", () => {
    const beagle = withAuto(EXAMPLE_RULES, [], t(R13, { species: "비글", route: "정맥(IV)" }), id);
    const evals = beagle.evals.filter((e) => e.on).map((e) => e.name);
    expect(evals).toContain("심전도");
    expect(evals).toContain("안과검사");
    expect(evals).not.toContain("TK 병행");
    expect(beagle.extras.map((x) => x.label)).toContain("정맥 투여");
    expect(beagle.groups.every((g) => g.rm === 0)).toBe(true);
    const left = evaluate(EXAMPLE_RULES, [beagle]).filter((h) => !h.done).map((h) => h.ruleId).sort();
    expect(left).toEqual(["ex-drf", "ex-recovery", "ex-tk"]);
  });
  it("요청서로 만든 초안: 시험마다 차례로 기본 포함 규칙을 넣고, 편집기에서 하나씩 넣은 것과 같다", () => {
    const a = t(R13, { species: "비글", route: "정맥(IV)" }), b = t(AMES, {}, 0);
    const data = { tests: [a, b] };
    const applied = applyAutoRules(EXAMPLE_RULES, data, id);
    const one = withAuto(EXAMPLE_RULES, [], a, id);
    expect(data.tests[0].evals.filter((e) => e.on).map((e) => e.name)).toEqual(one.evals.filter((e) => e.on).map((e) => e.name));
    expect(data.tests[0].groups).toEqual(a.groups);
    expect(applied.length).toBeGreaterThan(0);
    expect(applied.every((x) => x.test === "반복투여 13주")).toBe(true);
    expect(applied.map((x) => x.label)).toContain("심전도 추가");
  });
  it("초안: 다른 시험 추가와 제안 규칙은 넣지 않고 칩으로 남긴다", () => {
    const data = { tests: [t(R13, { species: "비글", route: "정맥(IV)" })] };
    const applied = applyAutoRules(EXAMPLE_RULES, data, id);
    expect(applied.map((x) => x.label).some((l) => l.includes("TK"))).toBe(false);
    expect(data.tests).toHaveLength(1);
    const chips = pendingChips(EXAMPLE_RULES, data.tests).map((c) => c.label);
    expect(chips.some((l) => l.includes("TK"))).toBe(true);
    expect(chips.some((l) => l.includes("앞에 추가"))).toBe(true);
  });
  it("초안: 규칙이 없으면 아무것도 바꾸지 않는다", () => {
    const a = t(R4);
    const data = { tests: [a] };
    expect(applyAutoRules([], data, id)).toEqual([]);
    expect(data.tests[0]).toBe(a);
  });
  it("다른 시험에 걸린 규칙은 새 시험에 대입하지 않는다", () => {
    const ames = t(AMES, {}, 0), ca = t(CA, {}, 0);
    const mn = withAuto(EXAMPLE_RULES, [ames, ca], t(MN), id);
    expect(mn.extras).toEqual([]);
  });
  it("고를 거리: 쓰지 않는 시험은 빼고, 규칙에만 적힌 시험·동물종도 넣는다", () => {
    const rows = [
      { item_key: R13, category: "일반독성", item: "반복투여 13주", available: true, species: ["SD 랫드"], routes: ["경구(PO)"] },
      { item_key: SINGLE, category: "일반독성", item: "단회(급성)투여독성", available: false, species: ["ICR 마우스"], routes: [] },
    ];
    const o = bpOptions(rows, EXAMPLE_RULES);
    expect(o.items.map((i) => i.key)).toContain(DRF4);
    expect(o.items.map((i) => i.key)).not.toContain(SINGLE);
    expect(o.items.find((i) => i.key === DRF4)?.item).toBe("용량결정(DRF) 4주");
    expect(o.species).toEqual(["SD 랫드", "비글"]);
    expect(o.routes).toEqual(["경구(PO)", "정맥(IV)"]);
  });
});

describe("과거 견적서 초안 (3단계)", () => {
  it("예시 초안은 모두 확인 전·과거 견적서·제안이고, 다듬어도 근거 파일이 남는다", () => {
    for (const d of SAMPLE_DRAFTS) {
      expect(d.status).toBe("draft");
      expect(d.origin).toBe("ai");
      expect(d.mode).toBe("suggest");
      const c = cleanRule(d);
      expect(c?.status).toBe("draft");
      expect(c?.origin).toBe("ai");
      expect(c?.evidence?.files?.length).toBe(d.evidence?.files?.length);
      expect(d.evidence!.seen).toBeLessThanOrEqual(d.evidence!.total);
    }
  });
  it("근거 파일은 예시 파일 목록 안에서만", () => {
    for (const d of SAMPLE_DRAFTS) for (const f of d.evidence?.files ?? []) expect(SAMPLE_FILES).toContain(f);
  });
  it("확인 전 초안은 견적서에 쓰이지 않는다", () => {
    const tests = [t(R13, { dosing: "13주" })];
    expect(evaluate(SAMPLE_DRAFTS, tests)).toEqual([]);
  });
  it("맞아요: 켜진 채로, 제안으로 들어가고 견적서에 칩으로 보인다", () => {
    const d = SAMPLE_DRAFTS.find((x) => x.id === "draft-tk")!;
    const on = acceptDraft({ ...d, mode: "auto" });
    expect(on.status).toBe("on");
    expect(on.mode).toBe("suggest");
    expect(on.origin).toBe("ai");
    expect(evaluate([on], [t(R13, { dosing: "13주" })]).map((h) => h.ruleId)).toContain("draft-tk");
  });
  it("근거 한 줄", () => {
    expect(evidenceLabel({ seen: 3, total: 4 })).toBe("과거 견적서 4건 중 3건");
    expect(evidenceLabel(null)).toBe("");
  });
});
