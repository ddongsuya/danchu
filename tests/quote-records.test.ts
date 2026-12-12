import { describe, expect, it } from "vitest";
import { cleanRecord, draftFingerprint, maskLabel, mine, recordFromDoc, recountLocal, type QuoteRecord, type RecTest } from "@/lib/quote-records";
import { SAMPLE_HISTORY, SAMPLE_RECORDS, SAMPLE_RECORD_FILES } from "@/lib/blueprint-import-sample";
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
    expect(text).toContain("일반독성 · 13주 이상이면 대조군·고용량군에 회복군 성별 5마리 (제안)");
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
