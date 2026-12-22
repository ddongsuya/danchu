import { describe, expect, it } from "vitest";
import { cleanRecord, draftFingerprint, maskLabel, memoryTarget, mine, recentRecords, recordFromDoc, recountLocal, ruleUsage, similarQuotes, usageLine, type MemoryTarget, type QuoteRecord, type RecTest } from "@/lib/quote-records";
import { SAMPLE_HISTORY, SAMPLE_OLD, SAMPLE_RECORDS, SAMPLE_RECORD_FILES, SAMPLE_SENT } from "@/lib/blueprint-import-sample";
import { EXAMPLE_RULES } from "@/lib/blueprint-examples";
import { cleanRule, describeRule, evaluate, type BpRule } from "@/lib/blueprint";
import type { DocTest } from "@/lib/quote-doc";

const R4 = "일반독성::반복투여 4주(랫드)";
const R13 = "일반독성::반복투여 13주(랫드)";
const AMES = "유전독성::복귀돌연변이(Ames, TG 471)";
const CA = "유전독성::염색체이상 in vitro(TG 473)";

const rt = (itemKey: string, weeks: number | null, more: Partial<RecTest> = {}): RecTest => {
  const [category, item] = itemKey.split("::");
  return { itemKey, category, item, weeks, species: "랫드", route: "경구", glp: "GLP", evals: [], extras: [], recovery: null, ...more };
};
const rec = (label: string, quotedOn: string | null, tests: RecTest[], source: QuoteRecord["source"] = "upload"): QuoteRecord => ({ source, label, quotedOn, tests });

describe("견적 이력에서 다시 세기 (4단계)", () => {
  const r = mine(SAMPLE_RECORDS);
  const text = r.drafts.map(describeRule);

  it("예시 기록 8건에서 기간 문턱 규칙과 함께 넣는 시험을 찾는다", () => {
    expect(text).toContain("일반독성 · 4주 이상이면 평가항목 TK 병행 추가 (제안)");
    expect(text).toContain("일반독성 · 4주 이상이면 비용 줄 조제물 분석 3,300,000원 (제안)");
    expect(text).toContain("일반독성 · 13주 이상이면 회복시험 추가 (대조군·고용량군 성별 5마리) (제안)");
    expect(text).toContain("복귀돌연변이(Ames, TG 471)이면 염색체이상 in vitro(TG 473) 함께 추가 (제안)");
    expect(r.drafts).toHaveLength(4);
    expect(r.records).toEqual({ upload: 8, danchu: 0 });
  });

  it("초안은 모두 확인 전·제안이고, 근거는 견적서 건수와 최근 파일 이름", () => {
    for (const d of r.drafts) {
      expect(d.status).toBe("draft");
      expect(d.mode).toBe("suggest");
      expect(d.origin).toBe("ai");
      expect(d.evidence!.seen).toBeLessThanOrEqual(d.evidence!.total);
      expect(d.evidence!.seen).toBeGreaterThanOrEqual(3);
      for (const f of d.evidence!.files ?? []) expect(SAMPLE_RECORD_FILES).toContain(f);
      expect(cleanRule(d)).not.toBeNull();
    }
    const tk = r.drafts.find((d) => d.do[0].type === "eval")!;
    expect(tk.evidence).toMatchObject({ seen: 5, total: 5 });
    expect(tk.evidence!.files![0]).toBe(SAMPLE_RECORD_FILES[7]);
  });

  it("두 번 나온 묶음 할인처럼 3건이 안 되는 것은 초안으로 내지 않는다", () => {
    expect(text.some((t) => t.includes("묶음 할인"))).toBe(false);
  });

  it("금액은 최근 견적서 3건의 가운데 값", () => {
    const recs = [
      rec("a", "2024-01-01", [rt(R4, 4, { extras: [{ label: "조제물 분석", amount: 1_000_000 }] })]),
      rec("b", "2026-01-01", [rt(R4, 4, { extras: [{ label: "조제물 분석", amount: 3_000_000 }] })]),
      rec("c", "2026-02-01", [rt(R4, 4, { extras: [{ label: "조제물분석", amount: 3_400_000 }] })]),
      rec("d", "2026-03-01", [rt(R4, 4, { extras: [{ label: "조제물 분석", amount: 3_200_000 }] })]),
    ];
    const d = mine(recs).drafts.find((x) => x.do[0].type === "line")!;
    expect(d.do[0]).toEqual({ type: "line", label: "조제물 분석", amount: 3_200_000 });
    expect(d.when).toEqual({ items: [R4] });
  });

  it("60%가 안 되면 내지 않는다", () => {
    const recs = [1, 2, 3, 4, 5].map((i) => rec(`r${i}`, null, [rt(R4, 4, i <= 2 ? { evals: [{ name: "안과검사" }] } : {})]));
    expect(mine(recs).drafts).toEqual([]);
  });

  it("시험 목록 표준에 든 평가항목은 더한 것으로 세지 않는다", () => {
    const recs = [1, 2, 3].map((i) => rec(`r${i}`, null, [rt(R4, 4, { evals: [{ name: "혈액학" }] })]));
    expect(mine(recs).drafts).toHaveLength(1);
    expect(mine(recs, { standard: new Map([[R4, ["혈액학"]]]) }).drafts).toEqual([]);
  });

  it("이미 있는 규칙과 같은 초안, 버린 초안은 다시 내지 않고 수만 센다", () => {
    const tk = r.drafts.find((d) => d.do[0].type === "eval")!;
    const existing: Pick<BpRule, "when" | "do">[] = [{ when: tk.when, do: [{ type: "eval", name: "TK  병행", amount: 999 }] }];
    const ca = r.drafts.find((d) => d.do[0].type === "test")!;
    const again = mine(SAMPLE_RECORDS, { existing, dismissed: new Set([draftFingerprint(ca.when, ca.do[0])]) });
    expect(again.drafts).toHaveLength(2);
    expect(again.same).toBe(1);
    expect(again.dismissed).toBe(1);
  });

  it("단추에서 보낸 견적서로만 찾은 초안은 '쌓인 규칙'(learned)", () => {
    const recs = [1, 2, 3].map((i) => rec(`Q-2026-00${i}`, null, [rt(AMES, null), rt(CA, null)], "danchu"));
    const d = mine(recs).drafts;
    expect(d).toHaveLength(1);
    expect(d[0].origin).toBe("learned");
    expect(mine(recs).records).toEqual({ upload: 0, danchu: 3 });
  });

  it("확인 전 초안은 견적서에 쓰이지 않고, 켜면 맞는 시험에 걸린다", () => {
    const tk = r.drafts.find((d) => d.do[0].type === "eval")!;
    const test = {
      uid: "t1", itemKey: R13, category: "일반독성", item: "반복투여 13주(랫드)", evals: [], groups: [], extras: [],
      cond: { species: "랫드", route: "경구", dosing: "13주", glp: "GLP" },
    };
    expect(evaluate([{ ...tk, id: "x" }], [test])).toEqual([]);
    expect(evaluate([{ ...tk, id: "x", status: "on" }], [test]).map((h) => h.ruleId)).toEqual(["x"]);
  });
});

describe("견적 기록 다듬기", () => {
  it("이름에서 메일·전화·사업자번호와 알고 있는 의뢰사 이름을 가린다", () => {
    expect(maskLabel("견적서_한빛바이오_kim@hanbit.co.kr_010-1234-5678.xlsx", ["한빛바이오"])).toBe("견적서_의뢰사_.xlsx");
    expect(maskLabel("견적서 123-45-67890 13주.pdf")).toBe("견적서 13주.pdf");
    expect(maskLabel("   ")).toBe("이름 없는 견적서");
  });

  it("받은 기록: 시험이 없으면 버리고, 글자 금액과 날짜를 다듬는다", () => {
    expect(cleanRecord({ label: "x", tests: [] })).toBeNull();
    const c = cleanRecord({
      label: "견적서_한빛바이오.xlsx", quotedOn: "2026-13-40",
      tests: [{ category: "일반독성", item: "반복투여 13주(랫드)", evals: ["TK 병행", { name: "안과", amount: "1,200,000" }], extras: [{ label: "조제물 분석", amount: "3,000,000" }, { label: "0원", amount: 0 }], recovery: { perSex: 5 } }],
    }, ["한빛바이오"])!;
    expect(c.label).toBe("견적서_의뢰사.xlsx");
    expect(c.quotedOn).toBeNull();
    expect(c.source).toBe("upload");
    expect(c.tests[0]).toMatchObject({
      itemKey: "일반독성::반복투여 13주(랫드)", weeks: 13,
      evals: [{ name: "TK 병행" }, { name: "안과", amount: 1_200_000 }],
      extras: [{ label: "조제물 분석", amount: 3_000_000 }],
      recovery: { groups: "ctrl_high", perSex: 5 },
    });
  });

  it("단추 견적서: 표준에 없던 평가항목·비용 줄·회복군만 남기고 이름은 견적번호", () => {
    const g = (rm: number) => ({ id: "g", label: "", dose: "", m: 10, f: 10, rm, rf: rm });
    const t = {
      uid: "u", itemKey: R13, category: "일반독성", item: "반복투여 13주(랫드)",
      std: { price: 1, groups: [g(0), g(0), g(0)], cond: {}, evals: ["혈액학"], summary: "" },
      cond: { species: "랫드", route: "경구", dosing: "13주", recovery: "", glp: "GLP", guideline: "" },
      groups: [g(5), g(0), g(5)],
      evals: [{ name: "혈액학", on: true, base: true }, { name: "TK 병행", on: true, base: false }, { name: "안과", on: false, base: false }],
      extras: [{ id: "x", label: "조제물 분석", amount: 3_000_000 }],
    } as unknown as DocTest;
    const r = recordFromDoc("Q-2026-0012", "2026-11-02", [t])!;
    expect(r).toMatchObject({ source: "danchu", label: "Q-2026-0012", quotedOn: "2026-11-02" });
    expect(r.tests[0]).toMatchObject({ weeks: 13, evals: [{ name: "TK 병행" }], extras: [{ label: "조제물 분석", amount: 3_000_000 }], recovery: { groups: "ctrl_high", perSex: 5 } });
  });

  it("다시 세기(검토 화면): 확인 안 한 초안만 바꾸고, 켜거나 끈 규칙·직접 만든 초안·버린 초안은 그대로 둔다", () => {
    const first = recountLocal(SAMPLE_HISTORY, []);
    expect(first.added).toBe(4);
    expect(new Set(first.rules.map((r) => r.id)).size).toBe(4);
    // 하나는 넣고(켜짐), 하나는 버린다
    const [keep, drop, ...rest] = first.rules;
    const on = { ...keep, status: "on" as const };
    const manual: BpRule = { id: "m1", when: { category: "약리" }, do: [{ type: "eval", name: "관찰" }], mode: "suggest", status: "draft", origin: "manual" };
    const dismissed = new Set(drop.do.map((a) => draftFingerprint(drop.when, a)));
    const again = recountLocal(SAMPLE_HISTORY, [on, manual, ...rest], dismissed);
    expect(again.added).toBe(2);
    expect(again.rules.find((r) => r.id === on.id)?.status).toBe("on");
    expect(again.rules.some((r) => r.id === "m1")).toBe(true);
    expect(again.rules.some((r) => describeRule(r) === describeRule(drop))).toBe(false);
    // 기록을 모두 지우면 확인 안 한 초안은 사라지고, 넣은 규칙은 남는다
    const none = recountLocal([], again.rules);
    expect(none.added).toBe(0);
    expect(none.rules.map((r) => r.id).sort()).toEqual([on.id, "m1"].sort());
  });
});

describe("넣은 규칙이 최근 견적에서 쓰였는지 (5단계)", () => {
  const TODAY = "2026-12-12";
  const tk: BpRule = { id: "tk", mode: "suggest", status: "on", origin: "manual", when: { category: "일반독성", match: "반복투여", minWeeks: 4 }, do: [{ type: "eval", name: "TK 병행" }] };
  const recov: BpRule = { id: "rc", mode: "auto", status: "on", origin: "manual", when: { category: "일반독성", match: "반복투여", minWeeks: 13 }, do: [{ type: "recovery", groups: "ctrl_high", perSex: 5 }] };
  const withTk = (d: string) => rec(`Q-${d}`, d, [rt(R4, 4, { evals: [{ name: "TK 병행" }] })]);
  const noTk = (d: string) => rec(`Q-${d}`, d, [rt(R4, 4)]);
  const days = (n: number) => Array.from({ length: n }, (_, i) => `2026-${String(11 - Math.floor(i / 28)).padStart(2, "0")}-${String(28 - (i % 28)).padStart(2, "0")}`);

  it("자주 쓰면 ok, 근거 줄에 건수", () => {
    const recs = days(6).map((d, i) => (i < 5 ? withTk(d) : noTk(d)));
    const u = ruleUsage([tk], recs, TODAY).tk;
    expect(u).toMatchObject({ matched: 6, used: 5, seen: 6, verdict: "ok", kept: false });
    expect(usageLine(u, "suggest")).toBe("최근 맞는 견적 6건 중 5건에서 썼어요");
  });

  it("제안 규칙은 30% 미만이면 끌지 묻는다", () => {
    const recs = days(10).map((d, i) => (i < 2 ? withTk(d) : noTk(d)));
    const u = ruleUsage([tk], recs, TODAY).tk;
    expect(u.verdict).toBe("low");
    expect(usageLine(u, "suggest")).toBe("최근 맞는 견적 10건 중 2건에서만 썼어요");
    const ok = ruleUsage([tk], days(10).map((d, i) => (i < 3 ? withTk(d) : noTk(d))), TODAY).tk;
    expect(ok.verdict).toBe("ok");
  });

  it("기본 포함 규칙은 빼는 게 절반을 넘으면 묻는다", () => {
    const r13 = (d: string, on: boolean) => rec(`Q-${d}`, d, [rt(R13, 13, on ? { recovery: { groups: "ctrl_high", perSex: 5 } } : {})]);
    const u = ruleUsage([recov], days(7).map((d, i) => r13(d, i < 3)), TODAY).rc;
    expect(u).toMatchObject({ matched: 7, used: 3, verdict: "low" });
    expect(usageLine(u, "auto")).toBe("기본 포함인데 최근 맞는 견적 7건 중 4건에서 뺐어요");
    expect(ruleUsage([recov], days(6).map((d, i) => r13(d, i < 3)), TODAY).rc.verdict).toBe("ok");
  });

  it("맞는 견적이 5건 미만이면 묻지 않는다", () => {
    const u = ruleUsage([tk], days(4).map(noTk), TODAY).tk;
    expect(u.verdict).toBe("few");
    expect(usageLine(u, "suggest")).toBe("최근 맞는 견적 4건 중 0건에서 썼어요");
  });

  it("1년 안 견적만 세고, 최근 10건까지만 본다", () => {
    const old = ["2025-11-01", "2025-10-01", "2025-09-01", "2025-08-01", "2025-07-01"].map(noTk);
    const recent = days(12).map(withTk);
    const u = ruleUsage([tk], [...old, ...recent], TODAY).tk;
    expect(u).toMatchObject({ matched: 10, used: 10, seen: 12, verdict: "ok" });
    expect(ruleUsage([tk], old, TODAY).tk.verdict).toBe("none");
  });

  it("최근 견적은 있는데 조건에 맞는 게 없으면 idle", () => {
    const ames = days(5).map((d) => rec(`A-${d}`, d, [rt(AMES, null)]));
    const u = ruleUsage([tk], ames, TODAY).tk;
    expect(u.verdict).toBe("idle");
    expect(usageLine(u, "suggest")).toBe("최근 1년 동안 이 조건에 맞는 견적이 없었어요");
    expect(usageLine(ruleUsage([tk], ames.slice(0, 2), TODAY).tk, "suggest")).toBe("");
  });

  it("그대로 두기는 맞는 견적이 5건 더 쌓일 때까지 묻지 않는다", () => {
    const recs = days(10).map(noTk);
    expect(ruleUsage([{ ...tk, usageAck: { seen: 10 } }], recs, TODAY).tk.kept).toBe(true);
    const more = days(15).map(noTk);
    expect(ruleUsage([{ ...tk, usageAck: { seen: 10 } }], more, TODAY).tk.kept).toBe(false);
  });

  it("꺼진 규칙과 초안은 세지 않고, 시험을 더하는 규칙은 그 시험이 견적에 있는지 본다", () => {
    const off = { ...tk, id: "off", status: "off" as const };
    const ca: BpRule = { id: "ca", mode: "suggest", status: "on", origin: "manual", when: { category: "유전독성", match: "Ames" }, do: [{ type: "test", itemKey: CA }] };
    const recs = days(5).map((d, i) => rec(`G-${d}`, d, i < 4 ? [rt(AMES, null), rt(CA, null)] : [rt(AMES, null)]));
    const u = ruleUsage([off, ca], recs, TODAY);
    expect(u.off).toBeUndefined();
    expect(u.ca).toMatchObject({ matched: 5, used: 4, verdict: "ok" });
  });

  it("미리보기 예시: 회복군 기본 규칙만 다시 볼 규칙이 된다", () => {
    const u = ruleUsage(EXAMPLE_RULES, [...SAMPLE_HISTORY, ...SAMPLE_SENT], TODAY);
    const looks = Object.entries(u).filter(([, v]) => v.verdict === "low" && !v.kept).map(([k]) => k);
    expect(looks).toEqual(["ex-recovery"]);
    expect(usageLine(u["ex-recovery"], "auto")).toBe("기본 포함인데 최근 맞는 견적 7건 중 4건에서 뺐어요");
  });
});

describe("비슷한 지난 견적 (6번, 기관 전용 AI 기억)", () => {
  const TODAY = "2026-12-14";
  const T13: MemoryTarget = { itemKey: R13, category: "일반독성", item: "반복투여 13주(랫드)", weeks: 13, species: "랫드", route: "경구", glp: "GLP" };
  const tk = { name: "TK 병행" };

  it("기록이 3건 미만이면 아무것도 내지 않는다", () => {
    const recs = [rec("a", "2026-10-01", [rt(R13, 13, { evals: [tk] })]), rec("b", "2026-11-01", [rt(R13, 13)])];
    expect(similarQuotes(recs, T13, TODAY)).toEqual({ quotes: [], counts: [], records: 2 });
  });

  it("같은 시험이 먼저, 같으면 조건이 더 맞는 것, 그다음 최근 것", () => {
    const recs = [
      rec("cat-13", "2026-12-01", [rt("일반독성::반복투여 13주(비글)", 13)]),
      rec("same-old", "2026-01-01", [rt(R13, 13)]),
      rec("same-new", "2026-11-01", [rt(R13, 13)]),
      rec("same-iv", "2026-12-10", [rt(R13, 13, { route: "정맥" })]),
      rec("ames", "2026-12-12", [rt(AMES, null)]),
    ];
    const m = similarQuotes(recs, T13, TODAY);
    expect(m.quotes.map((q) => q.label)).toEqual(["same-new", "same-old", "same-iv", "cat-13"]);
    expect(m.quotes.map((q) => q.same)).toEqual(["item", "item", "item", "category"]);
  });

  it("같은 대분류라도 기간·동물이 다 다르면 비슷하다고 보지 않는다", () => {
    const recs = [rec("a", "2026-10-01", [rt(R4, 4, { species: "비글" })]), rec("b", "2026-10-02", [rt(AMES, null)]), rec("c", "2026-10-03", [rt(AMES, null)])];
    expect(similarQuotes(recs, T13, TODAY).quotes).toEqual([]);
  });

  it("5건까지만, 더한 것은 그 5건에서 센다. 금액은 최근 3건의 가운데 값", () => {
    const recs = ["2026-06-01", "2026-07-01", "2026-08-01", "2026-09-01", "2026-10-01", "2026-11-01"].map((d, i) =>
      rec(`q${i}`, d, [rt(R13, 13, { evals: i % 2 ? [tk] : [], extras: [{ label: "조제물 분석", amount: 3_000_000 + i * 100_000 }] })]));
    const m = similarQuotes(recs, T13, TODAY);
    expect(m.quotes).toHaveLength(5);
    expect(m.quotes[0].label).toBe("q5");
    expect(m.counts).toEqual([
      { kind: "line", name: "조제물 분석", used: 5, of: 5, amount: 3_400_000 },
      { kind: "eval", name: "TK 병행", used: 3, of: 5, amount: null },
    ]);
  });

  it("1년이 넘은 견적은 old 로 표시한다", () => {
    const recs = [rec("a", "2025-12-01", [rt(R13, 13)]), rec("b", "2025-12-20", [rt(R13, 13)]), rec("c", null, [rt(R13, 13)])];
    const m = similarQuotes(recs, T13, TODAY);
    expect(Object.fromEntries(m.quotes.map((q) => [q.label, q.old]))).toEqual({ a: true, b: false, c: false });
  });

  it("견적서 시험 카드에서 비교할 시험을 만든다", () => {
    const t = { itemKey: R13, category: "일반독성", item: "반복투여 13주(랫드)", cond: { species: "랫드", route: "경구", dosing: "13주, 1일 1회", recovery: "없음", glp: "Non-GLP", guideline: "" } } as unknown as DocTest;
    expect(memoryTarget(t)).toEqual({ ...T13, glp: "Non-GLP" });
  });

  it("화면에 보낼 기록은 최근 것부터 정해진 수까지", () => {
    const recs = [rec("a", "2026-01-01", [rt(R13, 13)]), rec("b", "2026-03-01", [rt(R13, 13)]), rec("c", null, [rt(R13, 13)])];
    expect(recentRecords(recs, 2).map((r) => r.label)).toEqual(["b", "a"]);
  });

  it("미리보기 예시: 1년이 넘은 비글·정맥 견적이 가장 비슷하다", () => {
    const key = "일반독성::반복투여 13주(랫드)";
    const target: MemoryTarget = { ...T13, itemKey: key, species: "비글", route: "정맥(IV)" };
    const m = similarQuotes([...SAMPLE_HISTORY, ...SAMPLE_SENT, ...SAMPLE_OLD], target, TODAY);
    expect(m.quotes[0]).toMatchObject({ label: SAMPLE_OLD[0].label, old: true, same: "item" });
    expect(m.quotes).toHaveLength(5);
    expect(m.counts.find((c) => c.name === "TK 병행")).toMatchObject({ used: 5, of: 5 });
  });
});
