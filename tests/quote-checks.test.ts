import { describe, expect, it } from "vitest";
import { attachLines, mixedIn, pickStandard, splitStandard, RECOVERY_KEY, TK_KEY, VALIDATION_KEY } from "@/lib/companions";
import { catalogItems, itemKey, newVariant, type CatalogRow } from "@/lib/catalog";
import {
  addParts, blockers, docChecks, dropTest, enterPrice, openChecks, priceMissing, settleAmount, settleBlank, settleStandard, swapRecovery, withTodos,
} from "@/lib/quote-checks";
import { askedChanges, directTest, settleStd } from "@/lib/quote-checks";
import type { Cat } from "@/lib/rfq-schema";
import { cleanDocData, DEFAULT_VISIBLE, docMatchesQuote, docTotals, EMPTY_TERMS, priceOf, replyLines, testFromCatalog, testLines, type DocData, type DocTest } from "@/lib/quote-doc";

/* 본시험에 붙는 줄(회복시험·TK 등 별도 표준)과 확인할 곳. 금액은 계산 확인용 가상 값 */

const row = (category: Cat, item: string, p: Partial<CatalogRow> = {}): CatalogRow =>
  newVariant({ key: itemKey(category, item), category, item }, { glp: "GLP", species: ["SD 랫드"], route: "경구(PO)", routes: ["경구(PO)"], unit: "total", ...p });
const PK = "PK/TK/ADME·생체시료분석";
const host = row("일반독성", "반복투여 4주", { groups_ctrl: 1, groups_test: 3, per_sex: 10, dosing: "28일 · 1일 1회", weeks: 16, std_price: 40_000_000 });
const rec = (w: number, price: number | null, p: Partial<CatalogRow> = {}) => row("일반독성", "회복시험", { recovery_weeks: w, weeks: w, groups_ctrl: 1, groups_test: 1, per_sex: 5, std_price: price, ...p });
const tk = row(PK, "TK(독성동태)", { unit: "total", std_price: 12_000_000 });
const val = row(PK, "분석법 검증(Full)", { species: [], route: null, routes: [], std_price: 28_000_000 });
const ctxOf = (rows: CatalogRow[], requested: string[] = []) => {
  const byKey = new Map<string, CatalogRow[]>();
  for (const r of rows) byKey.set(r.item_key, [...(byKey.get(r.item_key) ?? []), r]);
  return { byKey, rates: new Map(), requested: new Set(requested) };
};
const asked = { recovery: "2주", tk: "포함", formulation: "", doseRange: "" };
const hostTest = (): DocTest => ({ ...testFromCatalog(host, []), uid: "h", rfqSeq: 1 });
const docOf = (tests: DocTest[]): DocData => ({ tests, visible: { ...DEFAULT_VISIBLE }, discount: 0, terms: { ...EMPTY_TERMS }, glp: "GLP" });

describe("별도 표준", () => {
  it("회복시험은 시험 표준에 등록할 수 있는 항목이다", () => {
    expect(catalogItems().filter((x) => x.key === RECOVERY_KEY)).toHaveLength(1);
  });
  it("회복시험·TK·분석법 검증이 본시험 아래 각각 한 줄이고 본시험 금액은 그대로다", () => {
    const h = hostTest();
    const { tests, covered } = attachLines(ctxOf([host, rec(2, 5_000_000), rec(4, 7_000_000), tk, val]), h, host, asked, new Set());
    expect(tests.map((t) => [t.role, t.partOf, t.rfqSeq, testLines(t).total])).toEqual([["recovery", "h", 1, 5_000_000], ["tk", "h", 1, 12_000_000], ["validation", "h", 1, 28_000_000]]);
    expect(testLines(h).total).toBe(40_000_000);
    expect(covered).toEqual(["회복군 2주", "TK 병행"]);
  });
  it("맞는 기간이 없으면 다른 기간 금액으로 대신 계산하지 않는다", () => {
    const h = hostTest();
    const { tests } = attachLines(ctxOf([host, rec(4, 7_000_000)]), h, host, { ...asked, tk: "" }, new Set());
    expect(tests).toHaveLength(1);
    expect(tests[0].title).toBe("회복시험 2주");
    expect(priceMissing(tests[0])).toBe(true);
  });
  it("표준가에 회복이 섞인 본시험에는 붙이지 않는다 (두 번 더하지 않게)", () => {
    const old = { ...host, recovery_weeks: 2, includes: ["TK 분석"] };
    expect(mixedIn(old)).toEqual(["recovery", "tk"]);
    expect(attachLines(ctxOf([old, rec(2, 5_000_000), tk, val]), hostTest(), old, asked, new Set())).toEqual({ tests: [], covered: [] });
  });
  it("요청서가 TK를 따로 골랐으면 붙이지 않고, 분석법 검증은 견적서에 하나만", () => {
    const c = ctxOf([host, tk, val], [TK_KEY]);
    expect(attachLines(c, hostTest(), host, { ...asked, recovery: "" }, new Set([VALIDATION_KEY])).tests).toEqual([]);
  });
  it("본시험에 연결한 표준이 먼저고, 다른 본시험 전용 표준은 쓰지 않는다", () => {
    const a = rec(2, 1, { extra: { host: host.item_key } }), b = rec(2, 2), c = rec(2, 3, { extra: { host: "일반독성::반복투여 13주" } });
    const get = (rows: CatalogRow[]) => pickStandard(rows, { host: host.item_key, species: "SD 랫드", weeks: 2 })?.std_price;
    expect([get([b, c, a]), get([c, b]), get([c])]).toEqual([1, 2, undefined]);
  });
  it("계통만 다른 TK 표준은 쓰고, 다른 동물의 표준은 쓰지 않는다", () => {
    const h = (species: string) => ({ ...hostTest(), cond: { ...hostTest().cond, species } });
    const price = (species: string) => testLines(attachLines(ctxOf([host, tk, val]), h(species), host, { ...asked, recovery: "" }, new Set()).tests[0]).total;
    expect([price("Wistar 랫드"), price("비글")]).toEqual([12_000_000, 0]);
  });
  it("섞인 표준을 나누면 두 표준의 합이 나누기 전 금액이고, 다시 섞이지 않는다", () => {
    const old = { ...host, recovery_weeks: 2, recovery_per_sex: 5, cond_prices: [{ species: "비글", price: 100_000_000 }] } as CatalogRow;
    const r = splitStandard(old, "recovery", { rep: 5_000_000, conds: [12_000_000] })!;
    expect([r.host.std_price, r.made.std_price, r.host.cond_prices?.[0].price, r.made.cond_prices?.[0].price]).toEqual([35_000_000, 5_000_000, 88_000_000, 12_000_000]);
    expect([mixedIn(r.host), r.made.recovery_weeks, r.made.extra.host]).toEqual([[], 2, host.item_key]);
    expect(splitStandard(old, "recovery", { rep: 5_000_000, conds: [] })).toBeNull();
    expect(splitStandard(old, "recovery", { rep: 40_000_000, conds: [1] })).toBeNull();
  });
  it("1식 금액으로 등록한 분석법 검증이 0원이 되지 않는다", () => {
    expect(testLines(testFromCatalog(val, [])).total).toBe(28_000_000);
  });
});

describe("회신으로 옮기기", () => {
  const full = () => { const h = hostTest(); return docOf([h, ...attachLines(ctxOf([host, rec(2, 5_000_000), tk, val]), h, host, asked, new Set()).tests]); };
  it("붙은 줄은 본시험 행에 더하고 회복 기간만큼 길어진다", () => {
    const [l] = replyLines(full());
    expect([l.seq, l.amount, l.weeks]).toEqual([1, 85_000_000, 18]);
    expect(l.extra.incl).toEqual(expect.arrayContaining(["회복시험 2주", "TK(독성동태)"]));
    expect(docMatchesQuote(full(), [{ seq: 1, avail: "가능", amount: 85_000_000 }])).toBe(true);
    expect(priceOf(full(), [{ seq: 1, name: "반복투여 4주" }]).rows[0]).toMatchObject({ amount: 85_000_000, priced: true });
  });
  it("한 줄이라도 금액이 없으면 일부만 더한 값을 보내지 않는다", () => {
    const h = hostTest();
    const d = docOf([h, ...attachLines(ctxOf([host]), h, host, asked, new Set()).tests]);
    expect(replyLines(d)[0].amount).toBe(0);
    expect(priceOf(d, [{ seq: 1, name: "반복투여 4주" }]).rows[0]).toMatchObject({ amount: null, why: "no_price" });
  });
  it("저장해도 붙은 자리와 확인할 곳이 남는다", () => {
    const d = full();
    d.tests[0].todos = [{ kind: "blank", key: "glp", label: "GLP 여부", asked: "", std: "GLP" }];
    const c = cleanDocData(JSON.parse(JSON.stringify(d)));
    expect(c.tests.map((t) => [t.role, t.partOf])).toEqual(d.tests.map((t) => [t.role, t.partOf]));
    expect(c.tests[0].todos).toEqual(d.tests[0].todos);
  });
});

describe("확인할 곳", () => {
  it("금액을 넣으면 네 갈래 모두 닫힌다", () => {
    for (const r of [row("일반독성", "반복투여 4주"), row(PK, "PK(약물동태)", { unit: "per_sample" }), row(PK, "분석법 검증(Full)"), row("조제물분석", "함량", { unit: "per_sample" })]) {
      const t = { ...testFromCatalog(r, []), uid: "x" };
      let d = docOf([t]);
      expect([r.item, openChecks(d).map((c) => c.kind)]).toEqual([r.item, ["price"]]);
      expect(blockers(d)).toHaveLength(1);
      d = enterPrice(d, "x", 3_000_000);
      expect([docTotals(d).sum, openChecks(d)]).toEqual([3_000_000, []]);
      expect(openChecks(enterPrice(d, "x", null))).toHaveLength(1);
    }
  });
  it("요청서 빈칸은 기관 기준으로 넣고 확인할 곳에 남긴다", () => {
    const t = withTodos(hostTest(), host, {}, []);
    expect(t.todos?.map((x) => x.key)).toEqual(["glp", "species", "route", "recovery", "tk"]);
    let d = docOf([t]);
    d = settleBlank(d, "h", "glp", "GLP");
    expect(openChecks(d).map((c) => c.key)).not.toContain("glp");
  });
  it("규칙이 없는 비GLP 요청은 금액이나 기준 유지를 고를 때까지 남는다", () => {
    const d = docOf([withTodos(hostTest(), host, { "일반독성.glpLevel": "Non-GLP", "일반독성.species": "랫드", route: "경구", "일반독성.recovery": "없음", "일반독성.tk": "미포함" }, [])]);
    const [c] = openChecks(d);
    expect([openChecks(d).length, c.key]).toEqual([1, "nonglp"]);
    const cut = settleAmount(d, "h", c, -4_000_000);
    expect([openChecks(cut).length, docTotals(cut).sum]).toEqual([0, 36_000_000]);
    const std = settleStandard(cut, "h", c);
    expect([openChecks(std).length, docTotals(std).sum, std.tests[0].cond.glp]).toEqual([0, 40_000_000, "GLP"]);
    expect(std.tests[0].why).toContain("요청 Non-GLP");
  });
  it("금액 차이가 없다고 확인하면 닫히고 저장 뒤에도 닫혀 있다", () => {
    const t = { ...hostTest(), todos: [{ kind: "diff" as const, key: "c:시험법", label: "시험법", asked: "OECD", std: "식약처" }] };
    const d = settleAmount(docOf([t]), "h", { key: "c:시험법", label: "시험법", asked: "OECD" }, 0);
    expect(openChecks(cleanDocData(JSON.parse(JSON.stringify(d))))).toEqual([]);
  });
  it("회복시험을 기관에 있는 기간으로 바꾸면 자리는 그대로고 메모가 남는다", () => {
    const h = hostTest();
    const blank = attachLines(ctxOf([host]), h, host, { ...asked, tk: "" }, new Set()).tests[0];
    const four = attachLines(ctxOf([host, rec(4, 7_000_000)]), h, host, { ...asked, recovery: "4주", tk: "" }, new Set()).tests[0];
    const d = swapRecovery(docOf([h, blank]), blank.uid, four);
    expect([d.tests[1].uid, d.tests[1].partOf, docTotals(d).sum]).toEqual([blank.uid, "h", 47_000_000]);
    expect(d.tests[0].why).toBe("회복시험: 요청 2주, 견적 4주");
  });
  it("줄은 본시험 묶음 끝에 들어가고, 본시험을 빼면 함께 빠진다", () => {
    const other = { ...hostTest(), uid: "z", rfqSeq: 2 };
    const part = attachLines(ctxOf([host, rec(2, 5_000_000)]), hostTest(), host, { ...asked, tk: "" }, new Set()).tests;
    const d = addParts(docOf([hostTest(), other]), "h", part);
    expect(d.tests.map((t) => t.partOf ?? t.uid)).toEqual(["h", "h", "z"]);
    expect(dropTest(d.tests, "h").map((t) => t.uid)).toEqual(["z"]);
    expect(docChecks(d).filter((c) => c.kind === "price")).toEqual([]);
  });
});

describe("견적서 직접 만들기의 공통 조건", () => {
  const rat: CatalogRow = { ...host, species: ["SD 랫드", "비글"], route: "경구(PO)", routes: ["경구(PO)", "정맥(IV)"], glp: "GLP", std_price: 30, cond_prices: [{ species: "비글", price: 90 }] };
  const open = (t: DocTest) => docChecks(docOf([t])).filter((c) => !c.done).map((c) => `${c.kind}:${c.label}`);
  it("비운 조건은 기관 기준으로 넣고, 표준이 여럿인 칸만 확인할 곳에 남긴다", () => {
    const t = directTest(rat, [], { species: "", route: "", glp: "" });
    expect(t.std.price).toBe(30);
    expect(open(t)).toEqual(expect.arrayContaining(["blank:동물종", "blank:투여 경로", "blank:GLP 여부", "blank:회복시험"]));
  });
  it("표준이 하나뿐인 동물종·경로는 직접 만들기에서 묻지 않는다", () => {
    const one = { ...rat, species: ["SD 랫드"], routes: ["경구(PO)"], cond_prices: [] };
    const t = directTest(one, [], { species: "", route: "", glp: "" });
    expect([t.cond.species, t.cond.route]).toEqual(["SD 랫드", "경구(PO)"]);
    expect(open(t).filter((x) => /동물종|경로/.test(x))).toEqual([]);
    expect(open(t)).toEqual(expect.arrayContaining(["blank:GLP 여부", "blank:회복시험"]));
  });
  it("기관이 하는 동물종이면 그 표준가로 바꾸고 다시 묻지 않는다", () => {
    const t = directTest(rat, [], { species: "비글", route: "경구(PO)", glp: "GLP" });
    expect([t.cond.species, t.std.price]).toEqual(["비글", 90]);
    expect(open(t).filter((x) => /동물종|경로|GLP/.test(x))).toEqual([]);
  });
  it("기관이 하지 않는 동물종은 기준과 다른 조건으로 남긴다", () => {
    const t = directTest(rat, [], { species: "미니피그", route: "", glp: "GLP" });
    expect(t.cond.species).toBe("SD 랫드");
    expect(open(t)).toContain("diff:동물종");
  });
});

describe("의뢰자가 적은 조건", () => {
  it("요청서 줄과 표준에서 다른 곳을 함께 세고, 같은 항목은 한 번만 센다", () => {
    const t: DocTest = { ...hostTest(), orig: { lines: [["동물종", "비글"], ["투여 기간", "4주"], ["양성 대조군", ""]] }, todos: [{ kind: "diff", key: "species", label: "동물종", asked: "비글", std: "SD 랫드" }, { kind: "blank", key: "route", label: "투여 경로", asked: "", std: "경구(PO)" }] };
    expect(askedChanges(docOf([t])).map((x) => `${x.label}:${x.asked}`)).toEqual(["동물종:비글", "투여 기간:4주"]);
  });

  it("시험만 고른 요청은 비어 있다", () => {
    const t: DocTest = { ...hostTest(), todos: [{ kind: "blank", key: "route", label: "투여 경로", asked: "", std: "경구(PO)" }] };
    expect(askedChanges(docOf([t]))).toEqual([]);
  });

  it("시험만 고른 요청은 빈 조건을 기관 표준으로 정해 둔다", () => {
    const t: DocTest = { ...hostTest(), todos: [{ kind: "blank", key: "route", label: "투여 경로", asked: "", std: "경구(PO)" }, { kind: "blank", key: "recovery", label: "회복시험", asked: "", std: "없음" }, { kind: "blank", key: "design", label: "군 구성", asked: "", std: "" }] };
    const done = settleStd(docOf([t]));
    expect(done.tests[0].todos!.map((x) => `${x.key}:${!!x.done}`)).toEqual(["route:true", "recovery:true", "design:false"]);
    expect(openChecks(done).filter((c) => c.kind === "blank").map((c) => c.key)).toEqual(["design"]);
  });

  it("상세 요청이 있으면 빈 조건을 그대로 묻는다", () => {
    const t: DocTest = { ...hostTest(), orig: { lines: [["동물종", "비글"]] }, todos: [{ kind: "blank", key: "route", label: "투여 경로", asked: "", std: "경구(PO)" }] };
    expect(settleStd(docOf([t])).tests[0].todos![0].done).toBeUndefined();
  });
});
