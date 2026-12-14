/**
 * 견적 이력에서 배우는 견적 설계도 (견적 설계도 4단계, 2026-12-12 사용자 결정).
 *
 * 견적이 쌓일수록 설계도가 정확해지도록, 견적서 한 건을 "견적 기록" 하나로 정리해 두고
 * 기록이 늘 때마다 다시 세어 규칙 초안을 낸다. AI 모델을 다시 훈련하지 않는다. 그래서 초안마다 근거(N건 중 M건)를 보여 줄 수 있다.
 *
 * - 배울 재료는 둘: 기관이 올린 과거 견적서(에이전트가 읽어 기록으로 정리, 원본 파일은 남기지 않는다)와
 *   단추 견적서 툴에서 만들어 보낸 견적서(보낸 견적서를 그때그때 기록으로 바꿔 센다).
 * - 기록에는 시험 구성·조건·추가한 평가항목·비용 줄·회복군만 둔다. 의뢰사 이름·연락처는 두지 않고, 파일 이름에서도 가린다.
 * - 우연을 규칙으로 착각하지 않게 최소 건수(3건)와 비율(60%)을 넘어야 초안을 낸다.
 * - 금액은 최근 견적서 3건의 가운데 값을 쓴다 (단가는 해마다 바뀐다).
 * - 배운 결과는 언제나 초안(제안)으로만 낸다. 기관이 확인해야 켜진다. 이미 있는 규칙과 같은 초안, 기관이 버린 초안은 다시 내지 않는다.
 * 순수 함수만 둔다 (테스트 대상).
 */
import { hasSubject, LIMITS, type BpDo, type BpEvidence, type BpRule, type BpWhen } from "./blueprint";
import { dosingWeeks, type DocTest } from "./quote-doc";

export type RecordSource = "upload" | "danchu";

/** 견적 기록 속 시험 하나. 평가항목은 표준 설계 밖에서 더한 것만 센다 */
export type RecTest = {
  itemKey: string;
  category: string;
  item: string;
  /** 투여 기간(주). 모르면 null */
  weeks: number | null;
  species: string;
  route: string;
  glp: "GLP" | "Non-GLP";
  evals: { name: string; amount?: number | null }[];
  extras: { label: string; amount: number }[];
  /** 회복군을 넣었으면 그 모양 */
  recovery: { groups: "ctrl_high" | "all"; perSex: number } | null;
};

export type QuoteRecord = {
  id?: string;
  source: RecordSource;
  /** 화면에 보이는 이름 (파일 이름이나 견적번호). 의뢰사 이름은 가린다 */
  label: string;
  /** 견적 날짜 (YYYY-MM-DD). 모르면 null */
  quotedOn: string | null;
  tests: RecTest[];
};

export const REC_LIMITS = { records: 500, tests: 60, evals: 40, extras: 40, label: 80, name: 80 } as const;

/** 초안을 낼 기준. 기관마다 나중에 고칠 수 있게 옵션으로 둔다 */
export type MineOptions = {
  minSeen?: number;
  minRatio?: number;
  /** 시험 목록의 표준 평가항목 (항목 키 → 평가항목 이름). 표준에 든 평가항목은 "더한 것"으로 세지 않는다 */
  standard?: ReadonlyMap<string, readonly string[]>;
  /** 이미 있는 규칙 (켜짐·꺼짐·초안 모두). 같은 초안은 다시 내지 않는다 */
  existing?: readonly Pick<BpRule, "when" | "do">[];
  /** 기관이 버린 초안의 지문 (draftFingerprint) */
  dismissed?: ReadonlySet<string>;
  /** 낼 초안 수 상한 */
  max?: number;
};

export const MINE_DEFAULTS = { minSeen: 3, minRatio: 0.6, max: 30 } as const;

export type MinedDraft = Omit<BpRule, "id">;
export type MineResult = {
  drafts: MinedDraft[];
  /** 이미 있는 규칙과 같아서 뺀 초안 수 */
  same: number;
  /** 기관이 버린 적 있어서 뺀 초안 수 */
  dismissed: number;
  /** 센 견적 기록 수 */
  records: { upload: number; danchu: number };
};

const norm = (s: string) => s.replace(/\s+/g, "").toLowerCase();
const glpOf = (s: string): "GLP" | "Non-GLP" => (/non|비\s*glp/i.test(s) ? "Non-GLP" : "GLP");

// ───────────── 받은 기록 다듬기 (에이전트·화면이 보낸 값) ─────────────

const EMAIL = /[\w.+-]+@[A-Za-z0-9-]+(\.[A-Za-z]{2,})+/g;
const PHONE = /(\+?\d{1,3}[-.\s]?)?\(?0\d{1,2}\)?[-.\s]?\d{3,4}[-.\s]?\d{4}/g;
const BIZNO = /\d{3}-\d{2}-\d{5}/g;

/**
 * 기록 이름에서 의뢰사를 가린다. 메일·전화·사업자번호는 늘 지우고, 기관이 견적서에 적어 온 의뢰사 이름(clients)은 "의뢰사"로 바꾼다.
 * 이름 목록에 없는 의뢰사는 에이전트가 올릴 때 가린다(액션 설명에 적어 둔다).
 */
export function maskLabel(label: string, clients: readonly string[] = []): string {
  let s = label.replace(/[\u0000-\u001f\u007f]/g, " ").replace(EMAIL, "").replace(BIZNO, "").replace(PHONE, "");
  const names = [...new Set(clients.map((c) => c.trim()).filter((c) => c.length >= 2))].sort((a, b) => b.length - a.length);
  for (const n of names) s = s.split(n).join("의뢰사");
  return s.replace(/\s{2,}/g, " ").trim().slice(0, REC_LIMITS.label) || "이름 없는 견적서";
}

const str = (v: unknown, max: number = REC_LIMITS.name): string => (typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max) : "");
const num = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v.replace(/,/g, "")) : NaN;
  return Number.isFinite(n) ? Math.round(n) : null;
};
const ymd = (v: unknown): string | null => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) ? v : null);

export function cleanRecTest(v: unknown): RecTest | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  const item = str(o.item);
  const category = str(o.category) || "기타";
  const itemKey = str(o.itemKey, 200) || (item ? `${category}::${item}` : "");
  if (!itemKey) return null;
  const w = num(o.weeks);
  const evals = (Array.isArray(o.evals) ? o.evals : []).map((e): RecTest["evals"][number] | null => {
    if (typeof e === "string") { const name = str(e); return name ? { name } : null; }
    if (!e || typeof e !== "object") return null;
    const name = str((e as Record<string, unknown>).name);
    if (!name) return null;
    const a = num((e as Record<string, unknown>).amount);
    return a != null && a > 0 && a <= LIMITS.amount ? { name, amount: a } : { name };
  }).filter((x): x is RecTest["evals"][number] => !!x).slice(0, REC_LIMITS.evals);
  const extras = (Array.isArray(o.extras) ? o.extras : []).map((e) => {
    if (!e || typeof e !== "object") return null;
    const label = str((e as Record<string, unknown>).label);
    const amount = num((e as Record<string, unknown>).amount);
    return label && amount && Math.abs(amount) <= LIMITS.amount ? { label, amount } : null;
  }).filter((x): x is RecTest["extras"][number] => !!x).slice(0, REC_LIMITS.extras);
  let recovery: RecTest["recovery"] = null;
  if (o.recovery && typeof o.recovery === "object") {
    const r = o.recovery as Record<string, unknown>;
    const perSex = num(r.perSex);
    if (perSex && perSex > 0) recovery = { groups: r.groups === "all" ? "all" : "ctrl_high", perSex: Math.min(perSex, LIMITS.perSex) };
  }
  return {
    itemKey, category, item: item || itemKey.split("::").pop() || itemKey,
    weeks: w != null && w > 0 && w <= LIMITS.weeks ? w : dosingWeeks(item),
    species: str(o.species), route: str(o.route), glp: o.glp === "Non-GLP" ? "Non-GLP" : "GLP",
    evals, extras, recovery,
  };
}

/** 받은 기록 하나를 다듬는다. 시험이 하나도 없으면 null. 이름은 maskLabel 로 가린다 */
export function cleanRecord(v: unknown, clients: readonly string[] = []): QuoteRecord | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  const tests = (Array.isArray(o.tests) ? o.tests : []).map(cleanRecTest).filter((x): x is RecTest => !!x).slice(0, REC_LIMITS.tests);
  if (tests.length === 0) return null;
  return { source: "upload", label: maskLabel(str(o.label, 200), clients), quotedOn: ymd(o.quotedOn), tests };
}

/**
 * 단추에서 만들어 보낸 견적서를 기록으로. 표준 설계에 없던 평가항목, 비용 줄, 표준에 없던 회복군만 "더한 것"으로 센다.
 * 이름은 견적번호만 쓴다 (의뢰사 이름을 넣지 않는다)
 */
export function recordFromDoc(docNo: string, issuedOn: string | null, tests: readonly DocTest[]): QuoteRecord | null {
  const out: RecTest[] = [];
  for (const t of tests.slice(0, REC_LIMITS.tests)) {
    if (!t.itemKey) continue;
    const std = new Set((t.std?.evals ?? []).map(norm));
    const evals = t.evals.filter((e) => e.on && !e.base && !std.has(norm(e.name))).map((e) => ({ name: e.name }));
    const extras = t.extras.filter((x) => x.label && x.amount).map((x) => ({ label: x.label, amount: Math.round(x.amount) }));
    const stdRec = (t.std?.groups ?? []).some((g) => g.rm + g.rf > 0);
    const withRec = t.groups.map((g, i) => ({ i, n: Math.max(g.rm, g.rf) })).filter((g) => g.n > 0);
    let recovery: RecTest["recovery"] = null;
    if (!stdRec && withRec.length > 0) {
      const all = withRec.length === t.groups.length && t.groups.length > 2;
      recovery = { groups: all ? "all" : "ctrl_high", perSex: Math.max(...withRec.map((g) => g.n)) };
    }
    out.push({
      itemKey: t.itemKey, category: t.category, item: t.item,
      weeks: dosingWeeks(t.cond.dosing) ?? dosingWeeks(t.item),
      species: t.cond.species, route: t.cond.route, glp: glpOf(t.cond.glp),
      evals, extras, recovery,
    });
  }
  if (out.length === 0) return null;
  return { source: "danchu", label: docNo || "단추 견적서", quotedOn: ymd(issuedOn), tests: out };
}

// ───────────── 다시 세기 ─────────────

/** 초안 하나의 지문. 금액·마리 수는 빼고 조건과 하는 일의 종류·이름만 본다 (같은 초안인지, 버린 초안인지 볼 때) */
export function draftFingerprint(when: BpWhen, a: BpDo): string {
  const w: Record<string, unknown> = {};
  for (const k of Object.keys(when).sort() as (keyof BpWhen)[]) {
    const v = when[k];
    w[k] = Array.isArray(v) ? [...v].map((x) => norm(String(x))).sort() : typeof v === "string" ? norm(v) : v;
  }
  const d = a.type === "eval" ? `eval:${norm(a.name)}` : a.type === "line" ? `line:${norm(a.label)}` : a.type === "test" ? `test:${a.itemKey}` : `recovery:${a.groups}`;
  return `${JSON.stringify(w)}|${d}`;
}

type Feat = { key: string; make: (occ: Occ[]) => BpDo };
/** 견적서 한 건 안에서 한 항목 키의 시험 (같은 시험이 두 번 들면 합친다) */
type Occ = { rec: QuoteRecord; idx: number; t: RecTest; feats: Set<string> };

/** 최근 견적서 3건 금액의 가운데 값 */
function recentMedian(vals: { on: string | null; idx: number; v: number }[]): number | null {
  if (vals.length === 0) return null;
  const recent = [...vals].sort((a, b) => (b.on ?? "").localeCompare(a.on ?? "") || b.idx - a.idx).slice(0, 3).map((x) => x.v).sort((a, b) => a - b);
  const m = recent.length;
  return m % 2 ? recent[(m - 1) / 2] : Math.round((recent[m / 2 - 1] + recent[m / 2]) / 2);
}

const mostCommon = <T,>(xs: T[]): T => {
  const c = new Map<string, { v: T; n: number }>();
  for (const x of xs) { const k = JSON.stringify(x); const e = c.get(k); if (e) e.n++; else c.set(k, { v: x, n: 1 }); }
  return [...c.values()].sort((a, b) => b.n - a.n)[0].v;
};

function featuresOf(t: RecTest, std: ReadonlySet<string>): Map<string, Feat> {
  const out = new Map<string, Feat>();
  for (const e of t.evals) {
    const k = `eval:${norm(e.name)}`;
    if (std.has(norm(e.name)) || out.has(k)) continue;
    out.set(k, {
      key: k,
      make: (occ) => {
        const names: string[] = []; const amts: { on: string | null; idx: number; v: number }[] = [];
        for (const o of occ) for (const x of o.t.evals) if (`eval:${norm(x.name)}` === k) { names.push(x.name); if (x.amount) amts.push({ on: o.rec.quotedOn, idx: o.idx, v: x.amount }); }
        const amount = amts.length * 2 >= occ.length ? recentMedian(amts) : null;
        return amount ? { type: "eval", name: mostCommon(names), amount } : { type: "eval", name: mostCommon(names) };
      },
    });
  }
  for (const x of t.extras) {
    const k = `line:${norm(x.label)}`;
    if (out.has(k)) continue;
    out.set(k, {
      key: k,
      make: (occ) => {
        const labels: string[] = []; const amts: { on: string | null; idx: number; v: number }[] = [];
        for (const o of occ) for (const y of o.t.extras) if (`line:${norm(y.label)}` === k) { labels.push(y.label); amts.push({ on: o.rec.quotedOn, idx: o.idx, v: y.amount }); }
        return { type: "line", label: mostCommon(labels), amount: recentMedian(amts) ?? x.amount };
      },
    });
  }
  if (t.recovery) {
    out.set("recovery", {
      key: "recovery",
      make: (occ) => {
        const r = occ.map((o) => o.t.recovery).filter((v): v is NonNullable<RecTest["recovery"]> => !!v);
        return { type: "recovery", groups: mostCommon(r.map((v) => v.groups)), perSex: mostCommon(r.map((v) => v.perSex)) };
      },
    });
  }
  return out;
}

const recCount = (os: Occ[]) => new Set(os.map((o) => o.idx)).size;

/** 근거: 센 건수와 최근 견적서 이름 5개. 모두 단추에서 보낸 견적서면 learned */
function evidenceOf(seen: Occ[], total: number): { ev: BpEvidence; learned: boolean } {
  const recs = [...new Map(seen.map((o) => [o.idx, o])).values()]
    .sort((a, b) => (b.rec.quotedOn ?? "").localeCompare(a.rec.quotedOn ?? "") || b.idx - a.idx);
  return {
    ev: { seen: recs.length, total, files: [...new Set(recs.map((o) => o.rec.label))].slice(0, 5) },
    learned: recs.length > 0 && recs.every((o) => o.rec.source === "danchu"),
  };
}

/**
 * 견적 기록을 세어 규칙 초안을 낸다.
 * 1) 대분류 + 투여 기간: 기간이 길어질 때부터 늘 더하는 것 (예: 반복투여 4주 이상이면 TK). 두 가지 이상 시험에 걸칠 때만 낸다
 * 2) 시험 하나: 그 시험을 넣을 때 늘 더하는 평가항목·비용 줄·회복군
 * 3) 함께 넣는 시험: 이 시험을 넣으면 늘 같이 넣는 다른 시험
 */
export function mine(records: readonly QuoteRecord[], opts: MineOptions = {}): MineResult {
  const minSeen = Math.max(2, opts.minSeen ?? MINE_DEFAULTS.minSeen);
  const minRatio = Math.min(1, Math.max(0.5, opts.minRatio ?? MINE_DEFAULTS.minRatio));
  const max = opts.max ?? MINE_DEFAULTS.max;
  const stdOf = (k: string) => new Set((opts.standard?.get(k) ?? []).map(norm));

  // 견적서마다 항목 키 하나에 시험 하나로 합친다
  const occ: Occ[] = [];
  records.forEach((rec, idx) => {
    const byKey = new Map<string, RecTest[]>();
    for (const t of rec.tests) byKey.set(t.itemKey, [...(byKey.get(t.itemKey) ?? []), t]);
    for (const [, ts] of byKey) {
      const t: RecTest = ts.length === 1 ? ts[0] : {
        ...ts[0],
        weeks: Math.max(...ts.map((x) => x.weeks ?? 0)) || ts[0].weeks,
        evals: ts.flatMap((x) => x.evals), extras: ts.flatMap((x) => x.extras), recovery: ts.find((x) => x.recovery)?.recovery ?? null,
      };
      occ.push({ rec, idx, t, feats: new Set(featuresOf(t, stdOf(t.itemKey)).keys()) });
    }
  });

  const cands: { when: BpWhen; act: BpDo; ev: BpEvidence; learned: boolean; ratio: number }[] = [];
  const featMaker = (os: Occ[], key: string): BpDo => {
    for (const o of os) { const f = featuresOf(o.t, stdOf(o.t.itemKey)).get(key); if (f) return f.make(os.filter((x) => x.feats.has(key))); }
    throw new Error("unreachable");
  };
  /** 대분류 규칙이 이미 설명한 것: 항목 키|특징 */
  const covered = new Set<string>();

  // 1) 대분류 + 투여 기간
  const byCat = new Map<string, Occ[]>();
  for (const o of occ) byCat.set(o.t.category, [...(byCat.get(o.t.category) ?? []), o]);
  for (const [category, os] of byCat) {
    const feats = new Set(os.flatMap((o) => [...o.feats]));
    const dated = os.filter((o) => o.t.weeks != null);
    const weeks = [...new Set(dated.map((o) => o.t.weeks!))].sort((a, b) => a - b);
    for (const key of feats) {
      // 기간 문턱마다 견줘서, 문턱 위에서는 늘 더하고 아래에서는 거의 안 더하는 문턱 가운데 가장 뚜렷한 것
      let best: { w: number; above: Occ[]; seen: Occ[]; below: Occ[]; ratio: number } | null = null;
      for (const w of weeks) {
        const above = dated.filter((o) => o.t.weeks! >= w);
        const below = os.filter((o) => o.t.weeks == null || o.t.weeks < w);
        const seen = above.filter((o) => o.feats.has(key));
        // 견적서 건수로 센다 (한 견적서에 같은 대분류 시험이 둘 들어도 한 건)
        const nAbove = recCount(above); const nSeen = recCount(seen);
        const ratio = nAbove ? nSeen / nAbove : 0;
        if (nAbove < minSeen || nSeen < minSeen || ratio < minRatio) continue;
        if (below.length > 0 && recCount(below.filter((o) => o.feats.has(key))) / recCount(below) >= minRatio / 2) continue;
        if (new Set(seen.map((o) => o.t.itemKey)).size < 2) continue;
        if (!best || ratio > best.ratio) best = { w, above, seen, below, ratio };
      }
      if (!best) continue;
      const when: BpWhen = best.w === weeks[0] && best.below.length === 0 ? { category } : { category, minWeeks: best.w };
      cands.push({ when, act: featMaker(best.seen, key), ...evidenceOf(best.seen, recCount(best.above)), ratio: best.ratio });
      for (const o of best.above) covered.add(`${o.t.itemKey}|${key}`);
    }
  }

  // 2) 시험 하나
  const byItem = new Map<string, Occ[]>();
  for (const o of occ) byItem.set(o.t.itemKey, [...(byItem.get(o.t.itemKey) ?? []), o]);
  for (const [itemKey, os] of byItem) {
    if (os.length < minSeen) continue;
    const feats = new Set(os.flatMap((o) => [...o.feats]));
    for (const key of feats) {
      if (os.every((o) => covered.has(`${itemKey}|${key}`))) continue;
      const seen = os.filter((o) => o.feats.has(key));
      if (seen.length < minSeen || seen.length / os.length < minRatio) continue;
      cands.push({ when: { items: [itemKey] }, act: featMaker(seen, key), ...evidenceOf(seen, os.length), ratio: seen.length / os.length });
    }
  }

  // 3) 함께 넣는 시험 (한쪽 방향만: 더 자주 함께 드는 쪽)
  const keysOf = new Map<number, Set<string>>();
  for (const o of occ) keysOf.set(o.idx, new Set([...(keysOf.get(o.idx) ?? []), o.t.itemKey]));
  const pairDone = new Set<string>();
  const pairs: { a: string; b: string; seen: Occ[]; total: number; ratio: number }[] = [];
  for (const [a, os] of byItem) {
    if (os.length < minSeen) continue;
    const others = new Set(os.flatMap((o) => [...keysOf.get(o.idx)!].filter((k) => k !== a)));
    for (const b of others) {
      const seen = os.filter((o) => keysOf.get(o.idx)!.has(b));
      const ratio = seen.length / os.length;
      if (seen.length >= minSeen && ratio >= minRatio) pairs.push({ a, b, seen, total: os.length, ratio });
    }
  }
  pairs.sort((x, y) => y.ratio - x.ratio || y.seen.length - x.seen.length || x.a.localeCompare(y.a));
  for (const p of pairs) {
    const k = [p.a, p.b].sort().join("|");
    if (pairDone.has(k)) continue;
    pairDone.add(k);
    cands.push({ when: { items: [p.a] }, act: { type: "test", itemKey: p.b }, ...evidenceOf(p.seen, p.total), ratio: p.ratio });
  }

  // 이미 있는 규칙·버린 초안과 견준다
  const have = new Set<string>();
  for (const r of opts.existing ?? []) for (const a of r.do) have.add(draftFingerprint(r.when, a));
  let same = 0; let dismissed = 0;
  const drafts: MinedDraft[] = [];
  const out = cands.filter((c) => hasSubject(c.when)).sort((a, b) => b.ratio - a.ratio || b.ev.seen - a.ev.seen);
  const seenFp = new Set<string>();
  for (const c of out) {
    const fp = draftFingerprint(c.when, c.act);
    if (seenFp.has(fp)) continue;
    seenFp.add(fp);
    if (have.has(fp)) { same++; continue; }
    if (opts.dismissed?.has(fp)) { dismissed++; continue; }
    if (drafts.length >= max) break;
    drafts.push({ when: c.when, do: [c.act], mode: "suggest", status: "draft", origin: c.learned ? "learned" : "ai", evidence: c.ev, note: "", sort: 100 + drafts.length });
  }
  return {
    drafts, same, dismissed,
    records: { upload: records.filter((r) => r.source === "upload").length, danchu: records.filter((r) => r.source === "danchu").length },
  };
}

/**
 * 검토 화면용 다시 세기: 확인하지 않은 AI·쌓인 초안을 빼고 기록을 다시 세어 붙인다. 켜거나 끈 규칙, 직접 만든 규칙은 그대로.
 * 서버는 lib/quote-records-db refreshDrafts 가 같은 일을 DB 에 한다
 */
export function recountLocal(records: readonly QuoteRecord[], rules: readonly BpRule[], dismissed: ReadonlySet<string> = new Set()): { rules: BpRule[]; added: number } {
  const kept = rules.filter((r) => !(r.status === "draft" && r.origin !== "manual"));
  const res = mine(records, { existing: kept, dismissed });
  const stamp = Date.now().toString(36);
  return { rules: [...kept, ...res.drafts.map((d, i) => ({ ...d, id: `learn-${stamp}-${i}` }))], added: res.drafts.length };
}

// ───────────── 넣은 규칙이 실제로 쓰이는지 (5번, 2026-12-12 사용자 결정) ─────────────

/**
 * 기준: 최근 1년 견적 가운데 조건이 맞은 최근 10건에서 규칙의 일을 넣은 비율.
 * "제안" 규칙은 30% 미만, "기본 포함" 규칙은 50% 미만이면 끌지 묻는다. 기본 포함은 견적서에 저절로 들어가므로
 * 견적서에 없으면 기관이 직접 뺀 것이라 더 강한 신호로 본다. 맞은 견적이 5건 미만이면 묻지 않는다.
 * 묻기만 하고 바꾸지 않는다. 끄는 건 기관이 누를 때만.
 */
export const USAGE = { months: 12, window: 10, minMatched: 5, lowSuggest: 0.3, lowAuto: 0.5, regrow: 5 } as const;

/**
 * ok 잘 쓰임 · few 아직 적음 · low 자주 안 씀(끌지 묻기) · idle 1년 동안 맞는 견적 없음 · none 견적 이력이 적어 말하지 않음
 */
export type UsageVerdict = "ok" | "few" | "low" | "idle" | "none";
/** matched 최근 맞은 견적(최대 10건) · used 그 가운데 규칙의 일을 넣은 수 · seen 1년 동안 맞은 견적 전체 · kept "그대로 두기"로 묻지 않음 */
export type RuleUsage = { matched: number; used: number; seen: number; verdict: UsageVerdict; kept: boolean };

function recMatches(w: BpWhen, t: RecTest, keys: ReadonlySet<string>): boolean {
  if (!hasSubject(w)) return false;
  if (w.items?.length && !w.items.includes(t.itemKey)) return false;
  if (w.category && w.category !== t.category) return false;
  if (w.match && !norm(t.item).includes(norm(w.match))) return false;
  if (w.minWeeks != null || w.maxWeeks != null) {
    if (t.weeks == null) return false;
    if (w.minWeeks != null && t.weeks < w.minWeeks) return false;
    if (w.maxWeeks != null && t.weeks > w.maxWeeks) return false;
  }
  if (w.species?.length && !w.species.some((s) => norm(s) === norm(t.species))) return false;
  if (w.routes?.length && !w.routes.some((r) => norm(r) === norm(t.route))) return false;
  if (w.glp && w.glp !== t.glp) return false;
  if (w.together?.length && !w.together.every((k) => keys.has(k))) return false;
  return true;
}

function recHas(a: BpDo, t: RecTest): boolean {
  switch (a.type) {
    case "eval": return t.evals.some((e) => norm(e.name) === norm(a.name));
    case "line": return t.extras.some((x) => norm(x.label) === norm(a.label));
    case "recovery": return !!t.recovery;
    case "test": return false;
  }
}

const monthsBefore = (ymdStr: string, m: number) => {
  const d = new Date(`${ymdStr}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() - m);
  return d.toISOString().slice(0, 10);
};

/** 켜진 규칙마다 최근 견적에서 쓰였는지 센다. today 는 YYYY-MM-DD */
export function ruleUsage(rules: readonly BpRule[], records: readonly QuoteRecord[], today: string): Record<string, RuleUsage> {
  const since = monthsBefore(today, USAGE.months);
  const recent = records
    .map((r, i) => ({ r, i }))
    .filter(({ r }) => !!r.quotedOn && r.quotedOn >= since && r.quotedOn <= today)
    .sort((a, b) => b.r.quotedOn!.localeCompare(a.r.quotedOn!) || a.i - b.i)
    .map((x) => x.r);
  const out: Record<string, RuleUsage> = {};
  for (const rule of rules) {
    if (rule.status !== "on") continue;
    let seen = 0;
    const hits: boolean[] = [];
    for (const rec of recent) {
      const keys = new Set(rec.tests.map((t) => t.itemKey));
      const ts = rec.tests.filter((t) => recMatches(rule.when, t, keys));
      if (ts.length === 0) continue;
      seen++;
      if (hits.length < USAGE.window) {
        hits.push(rule.do.every((a) => (a.type === "test" ? keys.has(a.itemKey) : ts.some((t) => recHas(a, t)))));
      }
    }
    const matched = hits.length;
    const used = hits.filter(Boolean).length;
    const limit = rule.mode === "auto" ? USAGE.lowAuto : USAGE.lowSuggest;
    const verdict: UsageVerdict =
      seen === 0 ? (recent.length >= USAGE.minMatched ? "idle" : "none")
      : matched < USAGE.minMatched ? "few"
      : used / matched < limit ? "low" : "ok";
    const kept = verdict === "low" && !!rule.usageAck && seen < rule.usageAck.seen + USAGE.regrow;
    out[rule.id] = { matched, used, seen, verdict, kept };
  }
  return out;
}

/** 규칙 카드에 보이는 한 줄. 말할 것이 없으면 빈 글 */
export function usageLine(u: RuleUsage | undefined, mode: BpRule["mode"]): string {
  if (!u || u.verdict === "none") return "";
  if (u.verdict === "idle") return "최근 1년 동안 이 조건에 맞는 견적이 없었어요";
  if (u.verdict === "low" && !u.kept) {
    return mode === "auto"
      ? `기본 포함인데 최근 맞는 견적 ${u.matched}건 중 ${u.matched - u.used}건에서 뺐어요`
      : `최근 맞는 견적 ${u.matched}건 중 ${u.used}건에서만 썼어요`;
  }
  return `최근 맞는 견적 ${u.matched}건 중 ${u.used}건에서 썼어요`;
}

// ───────────── 기관 전용 AI 기억 (6번) ─────────────

/**
 * 견적 에이전트와 견적서 편집 화면이 "우리 기관이 비슷한 시험을 어떻게 견적했는지"를 볼 때 쓴다.
 * 한 기관의 기록만 받는다 (호출부가 기관 id 로 거른다). 다른 기관 기록과 섞지 않고, 모델을 훈련하지 않는다.
 * - 같은 시험(항목 키)이 먼저, 그다음 같은 대분류에서 투여 기간·동물·경로·GLP 가 맞는 순.
 * - 비슷한 순으로 5건까지. 1년이 넘은 견적은 old 로 표시한다 (단가가 바뀌었을 수 있다).
 * - 기록이 3건 미만이면 아무것도 내지 않는다 (우연을 근거로 보이지 않게).
 */
export const MEMORY = { limit: 5, minRecords: 3, oldMonths: 12, counts: 6, sendRecords: 200 } as const;

/** 비교할 시험 (견적서 시험 카드나 요청서 시험에서 만든다) */
export type MemoryTarget = { itemKey: string; category: string; item: string; weeks: number | null; species: string; route: string; glp: "GLP" | "Non-GLP" };

export type SimilarQuote = {
  label: string;
  quotedOn: string | null;
  source: RecordSource;
  /** 1년이 넘은 견적 */
  old: boolean;
  /** item 같은 시험 · category 같은 대분류 */
  same: "item" | "category";
  test: RecTest;
};

/** 비슷한 견적에서 더한 것을 센 것. 예: TK, 5건 중 4건 */
export type MemoryCount = { kind: "eval" | "line" | "recovery"; name: string; used: number; of: number; amount: number | null };

export type TestMemory = { quotes: SimilarQuote[]; counts: MemoryCount[]; records: number };

export function memoryTarget(t: Pick<DocTest, "itemKey" | "category" | "item" | "cond">): MemoryTarget {
  return {
    itemKey: t.itemKey ?? "", category: t.category, item: t.item,
    weeks: dosingWeeks(t.cond.dosing) ?? dosingWeeks(t.item),
    species: t.cond.species, route: t.cond.route, glp: glpOf(t.cond.glp),
  };
}

function simScore(a: MemoryTarget, b: RecTest): { score: number; same: SimilarQuote["same"] } | null {
  let score: number;
  let same: SimilarQuote["same"];
  if (a.itemKey && a.itemKey === b.itemKey) { score = 100; same = "item"; }
  else if (a.category && norm(a.category) === norm(b.category)) { score = 40; same = "category"; }
  else return null;
  const weeks = a.weeks != null && a.weeks === b.weeks;
  const species = !!a.species && norm(a.species) === norm(b.species);
  // 같은 대분류는 기간이나 동물 중 하나는 맞아야 비슷하다고 본다
  if (same === "category" && !weeks && !species) return null;
  if (weeks) score += 15;
  if (species) score += 10;
  if (a.route && norm(a.route) === norm(b.route)) score += 10;
  if (a.glp === b.glp) score += 5;
  return { score, same };
}

/** 한 시험에 비슷한 지난 견적. today 는 YYYY-MM-DD */
export function similarQuotes(records: readonly QuoteRecord[], target: MemoryTarget, today: string, limit: number = MEMORY.limit): TestMemory {
  const empty: TestMemory = { quotes: [], counts: [], records: records.length };
  if (records.length < MEMORY.minRecords || (!target.itemKey && !target.category)) return empty;
  const oldBefore = monthsBefore(today, MEMORY.oldMonths);
  const found: (SimilarQuote & { score: number; i: number })[] = [];
  records.forEach((rec, i) => {
    let best: { score: number; same: SimilarQuote["same"]; t: RecTest } | null = null;
    for (const t of rec.tests) {
      const s = simScore(target, t);
      if (s && (!best || s.score > best.score)) best = { ...s, t };
    }
    if (!best) return;
    found.push({ label: rec.label, quotedOn: rec.quotedOn, source: rec.source, old: !!rec.quotedOn && rec.quotedOn < oldBefore, same: best.same, test: best.t, score: best.score, i });
  });
  found.sort((a, b) => b.score - a.score || (b.quotedOn ?? "").localeCompare(a.quotedOn ?? "") || a.i - b.i);
  const quotes = found.slice(0, Math.max(1, Math.min(limit, 20))).map(({ score: _s, i: _i, ...q }) => q);

  // 고른 견적에서 더한 것을 센다. 금액은 최근 견적 3건의 가운데 값
  const counts = new Map<string, { kind: MemoryCount["kind"]; names: string[]; used: number; amts: { on: string | null; idx: number; v: number }[] }>();
  quotes.forEach((q, idx) => {
    const seen = new Set<string>();
    const add = (key: string, kind: MemoryCount["kind"], name: string, amount?: number | null) => {
      if (seen.has(key)) return;
      seen.add(key);
      const c = counts.get(key) ?? { kind, names: [], used: 0, amts: [] };
      c.used++; c.names.push(name);
      if (amount) c.amts.push({ on: q.quotedOn, idx: -idx, v: amount });
      counts.set(key, c);
    };
    for (const e of q.test.evals) add(`eval:${norm(e.name)}`, "eval", e.name, e.amount ?? null);
    for (const x of q.test.extras) add(`line:${norm(x.label)}`, "line", x.label, x.amount);
    if (q.test.recovery) add("recovery", "recovery", "회복군");
  });
  const list: MemoryCount[] = [...counts.values()]
    .map((c) => ({ kind: c.kind, name: mostCommon(c.names), used: c.used, of: quotes.length, amount: recentMedian(c.amts) }))
    .sort((a, b) => b.used - a.used || a.name.localeCompare(b.name, "ko"))
    .slice(0, MEMORY.counts);
  return { quotes, counts: list, records: records.length };
}

/** 화면에 보낼 기록만 남긴다: 최근 견적 먼저 200건 */
export function recentRecords(records: readonly QuoteRecord[], max: number = MEMORY.sendRecords): QuoteRecord[] {
  return [...records].sort((a, b) => (b.quotedOn ?? "").localeCompare(a.quotedOn ?? "")).slice(0, max);
}
