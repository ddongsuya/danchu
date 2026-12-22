import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  applySaves, buildDraft, confirmBlank, enterPrice, evaluate, keepStandard, parseDraft, quoteNo, serializeDraft,
  setAddToList, setDiscount, setManual, setSaveStd, needsConfirm, allowOverLimit, type Draft,
} from "@/lib/quote-lab/engine";
import { ISSUED, REQ_DAON, REQ_GANA, REQ_MARU, RULES, STD_LIST, TODAY } from "@/lib/quote-lab/sample";
import { SCENARIOS, SITUATIONS } from "@/lib/quote-lab/situations";

/* 견적서 테스트 모드 상황 목록 (재설계 3단계, 2026-12-15 확정). 상황마다 "이렇게 나와야 맞아요"를 자동으로 확인한다. */

const run = (id: keyof typeof SCENARIOS, f: (d: Draft) => Draft = (d) => d) => {
  const sc = SCENARIOS[id];
  const d = f(buildDraft(sc.request, sc.list));
  return { d, e: evaluate(d, sc.list, sc.rules), sc };
};
const line = (d: Draft, name: string) => {
  const l = d.lines.find((x) => x.name === name);
  if (!l) throw new Error(`줄 없음: ${name}`);
  return l;
};
const evalOf = (e: ReturnType<typeof evaluate>, name: string) => e.lines.find((x) => x.line.name === name)!;

/** 가나바이오 초안의 확인할 곳 7곳을 모두 처리한 초안 */
const solveGana = (d: Draft) => {
  let x = d;
  for (const [n, v] of [["복귀돌연변이(Ames)", 6_500_000], ["hERG", 9_000_000], ["회복시험 4주", 8_000_000], ["TK(독성동태)", 12_000_000], ["분석법 검증(Full)", 25_000_000], ["조제물분석 함량", 8_000_000]] as const) x = enterPrice(x, line(x, n).id, v);
  x = confirmBlank(x, line(x, "반복투여 4주").id, "glp", "GLP", STD_LIST);
  return x;
};

describe("상황 목록", () => {
  it("37개이고 번호가 겹치지 않는다", () => {
    expect(SITUATIONS).toHaveLength(37);
    expect(new Set(SITUATIONS.map((s) => s.id)).size).toBe(37);
  });
  it("꼭 23, 가끔 11, 드묾 3", () => {
    const n = (l: string) => SITUATIONS.filter((s) => s.level === l).length;
    expect([n("꼭"), n("가끔"), n("드묾")]).toEqual([23, 11, 3]);
  });
  it("열 수 있는 상황은 예시와 시작 화면, 해 볼 일이 있다", () => {
    for (const s of SITUATIONS.filter((x) => x.open)) {
      expect(s.scenario && SCENARIOS[s.scenario], s.id).toBeTruthy();
      expect(s.screen, s.id).toBeTruthy();
      expect(s.try, s.id).toBeTruthy();
    }
  });
});

describe("시작", () => {
  it("A1 요청서 칸이 다 채워지면 초안이 바로 만들어지고 확인할 곳이 없다", () => {
    const { e } = run("daon");
    expect(e.lines.map((l) => l.line.name)).toEqual(["단회투여독성", "용량결정(DRF) 2주", "반복투여 4주", "회복시험 2주"]);
    expect(e.checks).toEqual([]);
    expect(e.ready).toBe(true);
    expect(e.totals.sum).toBe(54_000_000);
  });
  it("A2 세부 칸이 비면 기준 조건으로 채우고 그 칸을 모두 확인할 곳으로 보인다", () => {
    const { d, e } = run("maru");
    expect(line(d, "반복투여 4주").cond).toEqual({ species: "SD 랫드", route: "경구", glp: "GLP", recoveryWeeks: 2 });
    expect(e.checks.filter((c) => c.kind === "blank")).toHaveLength(7);
    expect(e.checks.every((c) => c.kind === "blank")).toBe(true);
    expect(e.ready).toBe(false);
  });
  it("A2 빈 칸을 확인하면 확인할 곳에서 사라진다", () => {
    let { d } = run("maru");
    for (const l of d.lines) for (const k of l.blanks) d = confirmBlank(d, l.id, k, l.cond[k], STD_LIST);
    expect(evaluate(d, STD_LIST, RULES).checks).toEqual([]);
  });
  it("A4 한 요청의 여러 시험이 한 견적서에 줄로 모인다 (병행 줄 포함 9줄)", () => {
    const { e } = run("gana");
    expect(e.lines.map((l) => l.line.name)).toEqual([
      "단회투여독성", "용량결정(DRF) 2주", "반복투여 4주", "회복시험 4주", "복귀돌연변이(Ames)", "hERG", "TK(독성동태)", "분석법 검증(Full)", "조제물분석 함량",
    ]);
  });
});

describe("표준 시험 찾기", () => {
  it("B1 표준가가 있는 시험은 그대로 들어가고 확인할 곳에 없다", () => {
    const { e } = run("gana");
    expect(evalOf(e, "단회투여독성").total).toBe(4_600_000);
    expect(e.checks.some((c) => c.title.startsWith("단회투여독성"))).toBe(false);
  });
  it("B2 금액이 빈 시험은 금액 없음으로 나오고, 넣으면 사라지며 표준가 저장은 꺼진 채로 시작한다", () => {
    const { d, e } = run("gana");
    const ames = line(d, "복귀돌연변이(Ames)");
    expect(e.checks.find((c) => c.lineId === ames.id)?.kind).toBe("price");
    expect(ames.saveStd).toBe(false);
    const d2 = enterPrice(d, ames.id, 6_500_000);
    const e2 = evaluate(d2, STD_LIST, RULES);
    expect(e2.checks.some((c) => c.lineId === ames.id)).toBe(false);
    expect(evalOf(e2, "복귀돌연변이(Ames)").total).toBe(6_500_000);
  });
  it("B3 목록에 없는 시험은 새 줄로 금액을 기다리고, 시험 목록에 더할 수 있다", () => {
    const { d, e } = run("gana");
    const herg = line(d, "hERG");
    expect(herg.stdId).toBeNull();
    expect(e.checks.find((c) => c.lineId === herg.id)?.detail).toMatch(/시험 표준에 없는/);
    const d2 = setAddToList(enterPrice(d, herg.id, 9_000_000), herg.id, true);
    const { list } = applySaves(STD_LIST, d2);
    expect(list.some((s) => s.name === "hERG")).toBe(true);
  });
  it("확인할 곳 7곳 (금액 없음 6, 빈 조건 1)", () => {
    const { e } = run("gana");
    const n = (k: string) => e.checks.filter((c) => c.kind === k).length;
    expect([n("price"), n("diff"), n("blank")]).toEqual([6, 0, 1]);
  });
});

describe("조정", () => {
  it("C1 Non-GLP는 기관 방식(비율 80%)으로 조정 줄이 된다", () => {
    const { e } = run("gana");
    const drf = evalOf(e, "용량결정(DRF) 2주");
    expect(drf.adjs).toEqual([{ key: "nonGlp", label: "Non-GLP (표준가의 80%)", amount: -3_600_000, rule: true }]);
    expect(drf.total).toBe(14_400_000);
  });
  it("C1 차감 방식과 별도 금액 방식도 계산된다", () => {
    const { d } = run("daon");
    const deduct = evaluate(d, STD_LIST, { ...RULES, nonGlp: { kind: "deduct", amount: 500_000 } });
    expect(evalOf(deduct, "용량결정(DRF) 2주").total).toBe(17_500_000);
    const list = STD_LIST.map((s) => (s.id === "drf2" ? { ...s, nonGlpPrice: 15_000_000 } : s));
    const price = evaluate(d, list, { ...RULES, nonGlp: { kind: "price" } });
    expect(evalOf(price, "용량결정(DRF) 2주").total).toBe(15_000_000);
  });
  it("C2 회복군 제외면 회복시험 줄이 없고, 기간을 고르면 그 기간의 표준이 따로 한 줄로 붙는다", () => {
    const { d, e } = run("sora");
    expect(e.lines.map((l) => [l.line.name, l.total])).toEqual([["반복투여 4주", 31_000_000]]);
    const id = line(d, "반복투여 4주").id;
    const two = confirmBlank(d, id, "recoveryWeeks", 2, STD_LIST);
    expect(evaluate(two, STD_LIST, RULES).lines.map((l) => [l.line.name, l.total])).toEqual([["반복투여 4주", 31_000_000], ["회복시험 2주", 4_000_000]]);
    // 표준이 없는 기간은 다른 기간 금액을 늘려 쓰지 않고 금액을 묻는다
    const eight = confirmBlank(two, id, "recoveryWeeks", 8, STD_LIST);
    expect(evaluate(eight, STD_LIST, RULES).lines.map((l) => [l.line.name, l.total])).toEqual([["반복투여 4주", 31_000_000], ["회복시험 8주", null]]);
    expect(confirmBlank(eight, id, "recoveryWeeks", 0, STD_LIST).lines).toHaveLength(1);
  });
  it("C3 TK 병행이면 TK와 분석법 검증이 함께 붙는다", () => {
    const { d } = run("gana");
    expect(line(d, "TK(독성동태)").attachedBy).toMatch(/TK 병행/);
    expect(line(d, "분석법 검증(Full)").attachedBy).toMatch(/분석법 검증/);
  });
  it("C4 조제물분석 포함이면 조제물분석 줄이 붙는다", () => {
    expect(line(run("gana").d, "조제물분석 함량").attachedBy).toMatch(/조제물분석/);
  });
  it("C5 규칙이 없는 기관은 조정이 빈 줄로 들어가고 확인할 곳이 된다. 금액을 넣거나 기준대로 고르면 사라진다", () => {
    const { d, e } = run("gana0");
    const diffs = e.checks.filter((c) => c.kind === "diff");
    expect(diffs.map((c) => c.key).sort()).toEqual(["nonGlp"]);
    expect(evalOf(e, "용량결정(DRF) 2주").total).toBeNull();
    const kept = keepStandard(d, line(d, "용량결정(DRF) 2주").id, "nonGlp", STD_LIST);
    expect(evalOf(evaluate(kept, STD_LIST, SCENARIOS.gana0.rules), "용량결정(DRF) 2주").total).toBe(18_000_000);
    expect(kept.memo[0]).toBe("용량결정(DRF) 2주: 요청 조건 Non-GLP, 견적 조건 GLP (기관 기준)");
    const d2 = setManual(d, line(d, "용량결정(DRF) 2주").id, "nonGlp", -4_000_000);
    const e2 = evaluate(d2, STD_LIST, SCENARIOS.gana0.rules);
    expect(e2.checks.filter((c) => c.kind === "diff")).toEqual([]);
    expect(evalOf(e2, "용량결정(DRF) 2주").total).toBe(14_000_000);
  });
  it("C6 Non-GLP는 반복투여와 회복시험에 따로 적용한다", () => {
    const { e } = run("barun");
    expect([evalOf(e, "반복투여 4주").total, evalOf(e, "회복시험 4주").total]).toEqual([24_800_000, 6_400_000]);
    expect(e.totals.steps.map((s) => s.label)).toEqual(["표준가", "디자인 변경", "Non-GLP", "조정률", "할인", "절사", "VAT"]);
  });
  it("C7 요청서의 DRF 2주가 용량결정 줄로 연결된다", () => {
    expect(line(run("gana").d, "용량결정(DRF) 2주").reqName).toBe("DRF 2주");
  });
});

describe("금액, 할인, 합계", () => {
  it("E1 할인 금액과 비율이 할인 줄과 합계에 반영된다", () => {
    const amt = run("daon", (d) => setDiscount(d, { kind: "amount", value: 3_000_000 })).e.totals;
    expect([amt.discount, amt.supply, amt.vat, amt.grand]).toEqual([3_000_000, 51_000_000, 5_100_000, 56_100_000]);
    const pct = run("daon", (d) => setDiscount(d, { kind: "pct", value: 5 })).e.totals;
    expect([pct.discount, pct.supply]).toEqual([2_700_000, 51_300_000]);
  });
  it("E2 조정률 뒤에 기관 단위로 절사하고 VAT를 따로 보인다", () => {
    const t = run("daonAdj").e.totals;
    expect([t.sum, t.adjust, t.round, t.supply, t.vat, t.grand]).toEqual([54_000_000, 1_620_000, -20_000, 55_600_000, 5_560_000, 61_160_000]);
  });
  it("E2 VAT 포함 기관은 합계 안에 VAT가 들어 있다", () => {
    const { d } = run("daon");
    const t = evaluate(d, STD_LIST, { ...RULES, vat: { pct: 10, mode: "included" } }).totals;
    expect(t.grand).toBe(54_000_000);
    expect(t.vat).toBe(4_909_091);
  });
  it("E3 할인이 한도를 넘으면 보내기 전에 한 번 더 묻는다", () => {
    const { d, e } = run("daon", (x) => setDiscount(x, { kind: "amount", value: 7_000_000 }));
    expect(e.totals.overLimit).toBe(true);
    expect(needsConfirm(e, d)).toMatch(/한도/);
    const d2 = allowOverLimit(d, true);
    expect(needsConfirm(evaluate(d2, STD_LIST, RULES), d2)).toBeNull();
  });
  it("E3 할인을 바꾸면 한 번 더 묻기가 다시 켜진다", () => {
    const d = allowOverLimit(run("daon").d, true);
    expect(setDiscount(d, { kind: "amount", value: 8_000_000 }).overLimitOk).toBe(false);
  });
  it("E4 공급가액이 0원 이하면 보내기가 막히고 이유가 보인다", () => {
    const { e } = run("daon", (d) => setDiscount(d, { kind: "amount", value: 60_000_000 }));
    expect(e.ready).toBe(false);
    expect(e.blockers.join(" ")).toMatch(/0원 이하/);
  });
  it("확인할 곳이 남아 있으면 미리보기가 잠긴다", () => {
    const { e } = run("gana");
    expect(e.ready).toBe(false);
    expect(e.blockers[0]).toMatch(/확인할 곳 7곳/);
  });
});

describe("보내기와 이후", () => {
  it("F1 견적번호는 그 달의 다음 순번이다", () => {
    expect(quoteNo(TODAY, ISSUED)).toBe("Q-2612-003");
    expect(quoteNo("2027-01-02", ISSUED)).toBe("Q-2701-001");
    expect(quoteNo(TODAY, [...ISSUED, "Q-2612-002-2"])).toBe("Q-2612-003");
  });
  it("F2 초안을 저장했다가 다시 열면 넣었던 내용이 그대로다", () => {
    const d = solveGana(run("gana").d);
    const back = parseDraft(serializeDraft(d));
    expect(back).toEqual(d);
    expect(evaluate(back!, STD_LIST, RULES).checks).toEqual([]);
  });
  it("F2 모양이 맞지 않는 저장본은 읽지 않는다", () => {
    expect(parseDraft("{")).toBeNull();
    expect(parseDraft(JSON.stringify({ lines: "x" }))).toBeNull();
    expect(parseDraft(null)).toBeNull();
  });
  it("가나바이오 7곳을 처리하면 미리보기가 열리고 합계가 맞다 (시안 값)", () => {
    const e = evaluate(solveGana(run("gana").d), STD_LIST, RULES);
    expect(e.ready).toBe(true);
    expect([e.totals.sum, e.totals.vat, e.totals.grand]).toEqual([118_500_000, 11_850_000, 130_350_000]);
  });
});

describe("기준이 쌓이는 것", () => {
  it("G1 표준가로 저장한 금액은 다음 견적에 자동으로 들어간다", () => {
    let d = solveGana(run("gana").d);
    d = setSaveStd(d, line(d, "복귀돌연변이(Ames)").id, true);
    const { list, saved } = applySaves(STD_LIST, d);
    expect(saved).toEqual(["복귀돌연변이(Ames)"]);
    const next = evaluate(buildDraft(REQ_GANA, list), list, RULES);
    expect(next.checks.some((c) => c.title === "복귀돌연변이(Ames)")).toBe(false);
    expect(evalOf(next, "복귀돌연변이(Ames)").total).toBe(6_500_000);
  });
  it("G2 저장하지 않으면 이번 견적에만 쓰이고 기준은 그대로다", () => {
    const d = solveGana(run("gana").d);
    const { list, saved } = applySaves(STD_LIST, d);
    expect(saved).toEqual([]);
    expect(list).toEqual(STD_LIST);
    expect(evaluate(buildDraft(REQ_GANA, list), list, RULES).checks.some((c) => c.title === "복귀돌연변이(Ames)")).toBe(true);
  });
});

describe("빈 조건에서 다른 값을 고르면 규칙이 다시 계산된다", () => {
  it("반복투여 4주의 빈 GLP 칸에서 Non-GLP를 고르면 80% 규칙이 붙는다", () => {
    let { d } = run("gana");
    d = enterPrice(d, line(d, "회복시험 4주").id, 8_000_000);
    d = confirmBlank(d, line(d, "반복투여 4주").id, "glp", "Non-GLP", STD_LIST);
    const e = evaluate(d, STD_LIST, RULES);
    expect([evalOf(e, "반복투여 4주").total, evalOf(e, "회복시험 4주").total]).toEqual([24_800_000, 6_400_000]);
  });
  it("요청서에 없는 기관(빈 요청)도 오류 없이 막힌다", () => {
    const e = evaluate(buildDraft({ ...REQ_MARU, tests: [] }, STD_LIST), STD_LIST, RULES);
    expect(e.ready).toBe(false);
    expect(REQ_DAON.tests).toHaveLength(3);
  });
});

/**
 * UX 라이팅 가이드(docs/ux-writing.md, 2026-11-27) 고정 용어와 7절 "값 뒤에 어미를 기계적으로 붙이지 않는다".
 * 2026-12-19 주인 지시: "우리 화면에 쓰이는 용어 전부 전수 조사 했엇는데 왜 또 이런 문구를 써?"
 */
describe("견적서 테스트 모드 문구가 UX 라이팅 가이드를 따른다", () => {
  const BANNED: { name: string; re: RegExp }[] = [
    { name: "받는 곳 (고정 용어: 고객사)", re: /받는 곳/ },
    { name: "보내는 곳 (고정 용어: 시험기관)", re: /보내는 곳/ },
    { name: "의뢰처 (고정 용어: 고객)", re: /의뢰처/ },
    { name: "회신서, 견적 답변 (고정 용어: 견적서)", re: /회신서|견적 답변/ },
    { name: "수락, 매칭, 낙찰", re: /수락|매칭|낙찰/ },
    { name: "견적서 보내기 (4절: 제출)", re: /견적서를 보냈|에 보내기|그대로 보내기/ },
    { name: "(으)로 같은 기계적 조사", re: /\(으\)로|\(이\)에요/ },
    { name: "값 뒤 어미 (7절)", re: /\$\{[^}]+\}\s*(예요|이에요|으로 |로 넣어|로 확인)/ },
  ];
  const FILES = [
    "components/cro/quote-lab/QuoteLab.tsx",
    "components/cro/quote-lab/Screens.tsx",
    "components/cro/quote-lab/LabClient.tsx",
    "lib/quote-lab/engine.ts",
    "lib/quote-lab/situations.ts",
  ];
  it("금지어와 값 뒤 어미가 없다", () => {
    const hits = FILES.flatMap((f) =>
      readFileSync(join(__dirname, "..", f), "utf8").split(/\r?\n/).flatMap((line: string, i: number) =>
        /^\s*(\/\/|\*|\/\*)/.test(line) ? [] : BANNED.filter((b) => b.re.test(line)).map((b) => `${f}:${i + 1} [${b.name}]`),
      ),
    );
    expect(hits).toEqual([]);
  });
});
