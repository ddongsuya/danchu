/**
 * 네 갈래 공통 견적서 쪽 (2026-12-23): 표지 → 견적 내용 → 시험 상세.
 * 시험 상세는 갈래마다 다르다. 독성은 조건·일정·군 구성·평가항목, 약동학은 채혈 일정·군·검체,
 * 개별 분석은 시료·분석 항목·방법. 효력은 PdPages 의 스키마·군 구성·평가항목을 쓴다.
 * 형광펜은 기관 표준과 달라진 곳에만.
 */
import { ANALYSES, anaLines, anaStd, type AnaLine } from "@/lib/analysis";
import { PK_COLLECT, pkAnimals, pkGroupAnimals, pkSamples, pkSampleText, type Kind, type PkDesign } from "@/lib/kind-design";
import { docChanges, docTotals, kindRows, kindSummary, mainAnimals, recoveryAnimals, scheduleWeeks, testKind, testLines, type DocChange, type DocData, type DocHead, type DocTest, type Phase, type QuoteStyle } from "@/lib/quote-doc";
import { docNoText } from "@/lib/quote-revs";
import { guideFor } from "@/lib/test-guide";
import { wonKo } from "@/lib/pd-quote";
import { Foot, Head, Logo, brandVars } from "./doc-parts";

const n = (v: number) => v.toLocaleString("ko-KR");
const signed = (v: number) => `${v > 0 ? "+" : v < 0 ? "-" : ""}${n(Math.abs(v))}`;
const KIND_DOC: Record<Kind, string> = { tox: "독성시험", pd: "효력시험", pk: "PK 시험", other: "개별 분석" };

/** 딸린 줄(회복·TK·분석법 검증)은 본시험의 갈래로 본다 */
const headKind = (t: DocTest, all: DocTest[]): Kind => { const p = t.partOf ? all.find((x) => x.uid === t.partOf) : undefined; return testKind(p ?? t); };
export function docKindName(d: DocData): string {
  const ks = [...new Set(d.tests.map((t) => headKind(t, d.tests)))];
  return ks.length === 1 ? KIND_DOC[ks[0]] : ks.length === 2 && ks.includes("pk") && ks.includes("other") ? KIND_DOC.pk : "비임상시험";
}

export function Sec({ title, sub, children }: { title: string; sub?: string; children: React.ReactNode }) {
  return (
    <section className="qp__sec">
      <div className="qp__sl"><h2>{title}</h2>{sub && <p>{sub}</p>}</div>
      <div className="qp__sb">{children}</div>
    </section>
  );
}
type KV = [string, React.ReactNode];
export const Kv = ({ rows }: { rows: KV[] }) => <dl className="qp__kv">{rows.filter(([, v]) => v !== "" && v != null).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>;
const Mark = ({ on, children }: { on: boolean; children: React.ReactNode }) => (on ? <mark className="qp__hl">{children}</mark> : <>{children}</>);

/** 구성 한 줄: "4군, 80마리" · "2군, 8시점, 48검체" · "검체 40개" */
export function sizeText(t: DocTest): string {
  if (t.groups.length) return `${t.groups.length}군, ${mainAnimals(t.groups) + recoveryAnimals(t.groups)}마리`;
  if (testKind(t) === "other" && t.kd?.other) return t.kd.other.n ? `${ANALYSES[t.kd.other.ana?.key ?? ""]?.n || "검체 수"} ${n(t.kd.other.n)}` : "";
  return kindSummary(t).replaceAll(" · ", ", ");
}
const inVitro = (t: DocTest) => /in vitro|동물 없음/i.test(t.cond.species);
const condText = (t: DocTest) => (testKind(t) === "other" ? [t.cond.glp] : [inVitro(t) ? "in vitro" : t.cond.species, t.cond.route === "해당 없음" ? "" : t.cond.route, t.cond.glp]).filter(Boolean).join(", ");

/* ── 표지 ── */

export function KindCover({ head, data, style, i, total }: { head: DocHead; data: DocData; style: QuoteStyle; i: number; total: number }) {
  const sum = docTotals(data), weeks = scheduleWeeks(data);
  const mains = data.tests.filter((t) => !t.partOf);
  const first = mains[0] ?? data.tests[0];
  const animals = data.tests.reduce((a, t) => a + mainAnimals(t.groups) + recoveryAnimals(t.groups) + (t.kd?.pd ? t.kd.pd.groups.reduce((x, g) => x + g.n, 0) : 0) + (t.kd?.pk && !t.partOf ? pkAnimals(t.kd.pk) : 0), 0);
  return (
    <section className="qd qd--cover qp" style={brandVars(style)}>
      <header className="qp__chead">
        <Logo style={style} />
        <dl className="qp__meta">
          <div><dt>견적번호</dt><dd className="qd__num">{docNoText(head)}</dd></div>
          <div><dt>작성일</dt><dd className="qd__num">{head.issuedOn}</dd></div>
          {head.validUntil && <div><dt>유효기간</dt><dd><span className="qd__num">{head.validUntil}</span>까지</dd></div>}
        </dl>
      </header>
      <div className="qp__cover qp__cover--list">
        <p className="qp__kicker">{docKindName(data)} 견적서</p>
        <h1 className="qp__title">{first?.title ?? "견적서"}{data.tests.length > 1 && <><br />외 {data.tests.length - 1}건</>}</h1>
        <p className="qp__sum">
          {animals > 0 && <>동물 {n(animals)}마리. </>}{weeks > 0 && <>착수부터 최종 보고서까지 {weeks}주.</>}
          <br /><b className="qd__num">{n(sum.supply)}원</b>(부가세 별도)입니다.
        </p>
        {data.tests.length > 0 && (
          <table className="qp__t qp__ctests">
            <thead><tr><th>시험</th><th>구성</th><th className="r">기간</th></tr></thead>
            <tbody>{data.tests.map((t) => <tr key={t.uid} data-sub={t.partOf ? "1" : undefined}><th scope="row">{t.title}</th><td>{sizeText(t) || condText(t)}</td><td className="r">{t.weeks ? `${t.weeks}주` : ""}</td></tr>)}</tbody>
          </table>
        )}
      </div>
      <Parties head={head} style={style} />
      <Foot label="표지" i={i} total={total} />
    </section>
  );
}

export function Parties({ head, style }: { head: DocHead; style: QuoteStyle }) {
  const s = style.supplier;
  return (
    <div className="qp__parties">
      <dl>
        <dt className="qp__ph">공급자</dt>
        <div><dt>기관명</dt><dd>{s.name || "기관명"}</dd></div>
        {s.address && <div><dt>주소</dt><dd>{s.address}</dd></div>}
        {s.person && <div><dt>담당</dt><dd>{s.person}</dd></div>}
        {(s.contact || s.email) && <div><dt>연락처</dt><dd>{[s.contact, s.email].filter(Boolean).join(", ")}</dd></div>}
      </dl>
      <dl>
        <dt className="qp__ph">의뢰자</dt>
        {head.client && <div><dt>의뢰자</dt><dd>{head.client}</dd></div>}
        {head.rfqNo && <div><dt>요청번호</dt><dd className="qd__num">{head.rfqNo}</dd></div>}
        {head.substance && <div><dt>시험물질</dt><dd>{head.substance}</dd></div>}
      </dl>
    </div>
  );
}

/* ── 견적 내용 ── */

/** 단가를 뺀 내역: "샘플당, 40 × 16,000" → "샘플당 × 40", "48검체 × 81,000" → "48검체" */
const plain = (note: string) => note.replace(/, ([\d,]+) × [\d,]+/g, " × $1").replace(/(\d[^\s×,]+) × [\d,]{3,}/g, "$1");
type Row = { label: string; note: string; amount: number };
/** 시험 하나의 금액 줄. 효력·약동학·개별 분석은 비용 칸마다 한 줄, 독성은 시험 금액 하나라 줄이 없다 */
function costRows(t: DocTest, data: DocData): Row[] {
  const rows = kindRows(t, data.rules);
  if (rows) return rows.filter((r) => r.amount !== 0).map((r) => ({ ...r, note: r.note.replaceAll(" · ", ", ") }));
  return [];
}
const showRows = (d: DocData) => d.visible.perTest && d.visible.adjust;
/** 비용 칸이 둘 이상일 때만 칸마다 줄을 낸다 */
const subRows = (t: DocTest, d: DocData): Row[] => { const xs = showRows(d) ? costRows(t, d) : []; return xs.length > 1 ? xs : []; };
const includes = (t: DocTest): string => (testKind(t) === "tox" ? t.evals.filter((e) => e.on).map((e) => e.name).join(", ") : "");
/** 표의 줄 높이를 한 줄 = 1 로 어림한다 */
const rowWeight = (t: DocTest, d: DocData) => 1.7 + (includes(t).length > 0 ? Math.ceil(includes(t).length / 44) * 0.75 : 0) + subRows(t, d).reduce((a, r) => a + (r.note.length > 40 || r.label.length > 16 ? 1.6 : 0.95), 0);
type QSheet = { tests: DocTest[]; totals: boolean; changes: boolean; terms: boolean };
const changeList = (d: DocData) => (showRows(d) ? d.tests.map((t) => ({ t, xs: docChanges(t) })).filter((x) => x.xs.length) : []);
const CAP = 27, TOTALS = 4.5, TERMS = 7;
/** 견적 내용을 A4 쪽으로 나눈다. 합계는 시험 줄과 같은 쪽에, 넘치면 마지막 시험부터 다음 쪽으로 옮긴다 */
export function quoteSheets(d: DocData): QSheet[] {
  const w = (xs: DocTest[]) => xs.reduce((a, t) => a + rowWeight(t, d), 0);
  const pages: DocTest[][] = [[]];
  for (const t of d.tests) { const cur = pages[pages.length - 1]; if (cur.length && w(cur) + rowWeight(t, d) > CAP) pages.push([t]); else cur.push(t); }
  const ch = changeList(d), changes = ch.length ? 2 + ch.reduce((a, c) => a + c.xs.length * 1.2 + (d.tests.length > 1 ? 1.2 : 0), 0) : 0;
  let last = pages[pages.length - 1];
  if (w(last) + TOTALS > CAP) {
    const next: DocTest[] = [];
    while (last.length > 1 && w(next) < CAP / 3) next.unshift(last.pop()!);
    if (next.length) { pages.push(next); last = next; }
  }
  const out: QSheet[] = pages.map((tests, k) => ({ tests, totals: k === pages.length - 1, changes: false, terms: false }));
  let left = CAP - w(last) - TOTALS;
  const tail = out[out.length - 1];
  if (changes && changes <= left) { tail.changes = true; left -= changes; }
  else if (changes) { out.push({ tests: [], totals: false, changes: true, terms: true }); return out; }
  if (TERMS <= left) tail.terms = true; else out.push({ tests: [], totals: false, changes: false, terms: true });
  return out;
}

function ChangeRows({ xs }: { xs: DocChange[] }) {
  return xs.map((c, k) => (
    <tr key={k}>
      <th scope="row">{c.item}</th><td>{c.was}</td><td><Mark on>{c.now}</Mark></td>
      {c.span > 0 && <td className="r qd__num qp__mid" rowSpan={c.span}>{c.gap ? "금액 미정" : c.amount ? signed(c.amount) : ""}</td>}
    </tr>
  ));
}

export function KindQuote({ head, data, style, i, total }: { head: DocHead; data: DocData; style: QuoteStyle; i: number; total: number }) {
  const t = docTotals(data), v = data.visible, weeks = scheduleWeeks(data);
  const terms: KV[] = [
    ["유효기간", head.validUntil ? `${head.validUntil}까지` : ""], ["소요 기간", weeks ? `착수부터 최종 보고서까지 ${weeks}주` : ""], ["결제 조건", data.terms.pay], ["별도 비용", data.terms.extra],
    ["확인할 것", data.tests.flatMap((x) => x.asks ?? []).filter(Boolean).join(", ")], ["비고", data.terms.note], ["변경 사유", head.rev ? head.revNote?.trim() ?? "" : ""],
  ];
  return quoteSheets(data).map((s, k) => (
    <section key={k} className="qd qp" style={brandVars(style)}>
      <Head head={head} style={style} right={<span className="qd__num">{docNoText(head)}</span>} />
      {k === 0 && <h1 className="qp__h1">견적 내용</h1>}
      {(s.tests.length > 0 || s.totals) && (
        <Sec title="금액" sub="단위 원">
          <table className="qp__t">
            <thead><tr><th>구분</th><th>포함 내용</th>{v.perTest && <th className="r">금액</th>}</tr></thead>
            {s.tests.map((x) => (
              <tbody key={x.uid} className="qp__tb">
                <tr className="qp__tt"><th scope="row">{x.title}</th><td>{[condText(x), sizeText(x)].filter(Boolean).join(", ")}{includes(x) && <small>{includes(x)}</small>}</td>{v.perTest && <td className="r qd__num">{n(testLines(x, data.rules).total)}</td>}</tr>
                {subRows(x, data).map((r, j) => <tr key={j} className="qp__sub"><td>{r.label}</td><td>{v.formula ? r.note : plain(r.note)}</td><td className="r qd__num">{n(r.amount)}</td></tr>)}
              </tbody>
            ))}
            {s.totals && (
              <tbody>
                {t.discount > 0 && <tr className="qp__sub"><td colSpan={v.perTest ? 2 : 1}>할인</td>{!v.perTest && <td />}<td className="r qd__num">{signed(-t.discount)}</td></tr>}
                {t.rounding !== 0 && <tr className="qp__sub"><td colSpan={2}>단수 정리</td><td className="r qd__num">{signed(t.rounding)}</td></tr>}
                <tr className="qp__sub qp__sum1"><td colSpan={2}>공급가액</td><td className="r qd__num">{n(t.supply)}</td></tr>
                <tr className="qp__sub"><td colSpan={2}>부가세 10%</td><td className="r qd__num">{n(t.vat)}</td></tr>
              </tbody>
            )}
          </table>
          {s.totals && <div className="qp__grand"><b>합계</b><span><span className="qp__gn"><span className="qp__big qd__num">{n(t.grand)}</span>원</span><small>{wonKo(t.grand)} 원</small></span></div>}
        </Sec>
      )}
      {s.changes && (
        <Sec title={"기관 표준에서\n달라진 곳"}>
          <table className="qp__t">
            <thead><tr><th>항목</th><th>기관 표준</th><th>이번 견적</th><th className="r">금액</th></tr></thead>
            {changeList(data).map(({ t: x, xs }) => (
              <tbody key={x.uid}>
                {data.tests.length > 1 && <tr className="qp__tt"><th scope="rowgroup" colSpan={4}>{x.title}</th></tr>}
                <ChangeRows xs={xs} />
              </tbody>
            ))}
          </table>
        </Sec>
      )}
      {s.terms && <Sec title="거래 조건"><Kv rows={terms} /></Sec>}
      {s.terms && <div className="qp__sign"><span>담당자</span><span>기관 직인</span></div>}
      <Foot label="견적 내용" i={i + k} total={total} />
    </section>
  ));
}

/* ── 시험 상세 ── */

/** 주 단위 일정. 기간은 칸 채움, 한 시점은 점 */
export function WeekSchema({ phases, weeks }: { phases: Phase[]; weeks: number }) {
  const W = Math.max(1, weeks, ...phases.map((p) => p.start + p.weeks));
  const step = W <= 16 ? 1 : W <= 32 ? 2 : W <= 60 ? 4 : 8;
  return (
    <div className="qp__sch" style={{ ["--days" as string]: W }}>
      {phases.map((p) => (
        <div key={p.id} className="qp__srow">
          <span>{p.name}</span>
          <span className="qp__scells" data-dense={W > 40 ? "1" : undefined}>
            {Array.from({ length: W }, (_, k) => {
              const on = k >= p.start && k < p.start + p.weeks;
              return <i key={k} data-k={on ? (p.kind === "point" ? "point" : "bar") : undefined} data-tone={on && p.kind !== "point" ? (p.kind === "run" ? 2 : p.kind === "recovery" ? 1 : 0) : undefined} />;
            })}
          </span>
        </div>
      ))}
      <div className="qp__srow qp__saxis" aria-hidden="true"><span /><span className="qp__scells">{Array.from({ length: W }, (_, k) => <i key={k}>{k % step === 0 ? `${k + 1}주` : ""}</i>)}</span></div>
    </div>
  );
}

const Desc = ({ t }: { t: DocTest }) => {
  const paras = t.description.split(/\n+/).map((x) => x.trim()).filter(Boolean);
  return <>{paras.map((p, k) => <p key={k} className="qp__p">{p}</p>)}</>;
};
function Notes({ t }: { t: DocTest }) {
  const asks = (t.asks ?? []).filter(Boolean);
  if (!t.why && !asks.length) return null;
  return <Sec title="설계 메모"><Kv rows={[["설계 이유", t.why ?? ""], ["확인할 것", asks.join(", ")]]} /></Sec>;
}
/** 조건 값. 기관 표준과 다르면 형광 */
const cond = (t: DocTest, k: keyof DocTest["cond"], text = t.cond[k]): React.ReactNode => (text ? <Mark on={!!t.catalogId && (t.std.cond[k] ?? "") !== t.cond[k]}>{text}</Mark> : "");

function ToxDetail({ t, guide }: { t: DocTest; guide: boolean }) {
  const g = guideFor(t), vitro = inVitro(t);
  const heads = mainAnimals(t.groups) + recoveryAnimals(t.groups);
  const rec = t.groups.some((x) => x.rm + x.rf > 0);
  const std = new Map(t.std.groups.map((x) => [x.id, x]));
  const evals = t.evals.filter((e) => e.on || e.base);
  const cell = (x: DocTest["groups"][number], k: "m" | "f" | "rm" | "rf") => { const s = std.get(x.id); return <td className="r qd__num"><Mark on={!!t.std.groups.length && !!s && s[k] !== x[k]}>{x[k] || "-"}</Mark></td>; };
  const sum = (k: "m" | "f" | "rm" | "rf") => t.groups.reduce((a, x) => a + x[k], 0);
  return (
    <>
      <Sec title="시험 개요">
        {guide && g && <p className="qp__p">{g.what}</p>}
        <Kv rows={[
          [vitro ? "시험계" : "동물", vitro ? cond(t, "species", "in vitro") : <>{cond(t, "species")}{heads ? `, ${n(heads)}마리` : ""}</>],
          ["투여 경로", t.cond.route === "해당 없음" ? "" : cond(t, "route")], ["투여 기간", cond(t, "dosing")], ["회복 기간", t.cond.recovery === "없음" ? "" : cond(t, "recovery")],
          ["시험 기준", cond(t, "glp")], ["가이드라인", t.cond.guideline || (guide ? g?.basis ?? "" : "")], ["주요 평가", guide ? g?.looks.join(", ") ?? "" : ""],
        ]} />
        <Desc t={t} />
      </Sec>
      {t.phases.length > 0 && t.weeks && <Sec title="시험 일정" sub={`착수부터 ${t.weeks}주`}><WeekSchema phases={t.phases} weeks={t.weeks} /></Sec>}
      {t.groups.length > 0 && (
        <Sec title="군 구성" sub={`${t.groups.length}군, ${heads}마리`}>
          <table className="qp__t">
            <thead>
              {rec && <tr><th colSpan={2} /><th colSpan={2} className="r">본시험</th><th colSpan={2} className="r">회복</th><th /></tr>}
              <tr><th>군</th><th>용량</th><th className="r">수컷</th><th className="r">암컷</th>{rec && <><th className="r">수컷</th><th className="r">암컷</th></>}<th className="r">합계</th></tr>
            </thead>
            <tbody>
              {t.groups.map((x) => <tr key={x.id} data-hl={t.std.groups.length && !std.has(x.id) ? "1" : undefined}><th scope="row">{x.label}</th><td>{x.dose || "협의"}</td>{cell(x, "m")}{cell(x, "f")}{rec && <>{cell(x, "rm")}{cell(x, "rf")}</>}<td className="r qd__num">{x.m + x.f + x.rm + x.rf}</td></tr>)}
              <tr className="qp__tot"><th scope="row" colSpan={2}>합계</th><td className="r qd__num">{sum("m")}</td><td className="r qd__num">{sum("f")}</td>{rec && <><td className="r qd__num">{sum("rm")}</td><td className="r qd__num">{sum("rf")}</td></>}<td className="r qd__num">{heads}</td></tr>
            </tbody>
          </table>
        </Sec>
      )}
      <Evals title="평가항목" evals={evals} />
    </>
  );
}

function Evals({ title, evals }: { title: string; evals: DocTest["evals"] }) {
  const base = evals.filter((e) => e.base && e.on), add = evals.filter((e) => !e.base && e.on), off = evals.filter((e) => e.base && !e.on);
  if (!base.length && !add.length && !off.length) return null;
  const names = (xs: DocTest["evals"], hl = false) => (xs.length ? <Mark on={hl}>{xs.map((e) => e.name).join(", ")}</Mark> : "");
  return <Sec title={title} sub={`${base.length + add.length}개`}><Kv rows={[["기본 포함", names(base)], ["추가", names(add, true)], ["제외", names(off, true)]]} /></Sec>;
}

/** 채혈 일정: 줄 = 군(교차채혈은 개체 묶음), 칸 = 채혈 시점 */
export function PkSchema({ p }: { p: PkDesign }) {
  const T = p.times.length;
  if (!T || !p.groups.length) return null;
  const rows: { name: string; on: (k: number) => boolean }[] = p.groups.flatMap((g, i) => {
    const label = `G${i + 1} ${g.label}`;
    if (p.collect !== "sparse" || !p.perPoint || g.n <= p.perPoint) return [{ name: `${label}, ${g.n}마리`, on: () => true }];
    const sets = Math.ceil(g.n / p.perPoint);
    return Array.from({ length: sets }, (_, s) => ({ name: `${label}, ${s * p.perPoint! + 1}~${Math.min(g.n, (s + 1) * p.perPoint!)}번`, on: (k: number) => k % sets === s }));
  });
  return (
    <table className="qp__pk">
      <thead><tr><th>군</th>{p.times.map((x, k) => <th key={k} scope="col">{x.replace("시간", "h").replace("분", "m")}</th>)}</tr></thead>
      <tbody>{rows.map((r) => <tr key={r.name}><th scope="row">{r.name}</th>{p.times.map((x, k) => <td key={k}>{r.on(k) && <i data-k={p.collect === "terminal" ? "end" : "draw"}><span className="sr-only">채혈</span></i>}</td>)}</tr>)}</tbody>
    </table>
  );
}

function PkDetail({ t, guide }: { t: DocTest; guide: boolean }) {
  const p = t.kd!.pk!, sp = t.std.kd?.pk, g = guideFor(t);
  const has = !!sp?.groups.length, std = new Map((sp?.groups ?? []).map((x) => [x.id, x]));
  const how = PK_COLLECT.find(([k]) => k === (p.collect ?? "serial"))![1];
  const routes = [...new Set(p.groups.map((x) => x.route).filter(Boolean))];
  const heads = pkAnimals(p), N = pkSamples(p);
  const diff = (a: unknown, b: unknown) => has && JSON.stringify(a ?? null) !== JSON.stringify(b ?? null);
  return (
    <>
      <Sec title="시험 개요">
        {guide && g && <p className="qp__p">{g.what}</p>}
        <Kv rows={[
          ["시험 종류", p.types.join(", ")], ["동물", <>{cond(t, "species")}{heads ? `, ${n(heads)}마리` : ""}</>], ["투여 경로", routes.join(", ") || (t.cond.route === "해당 없음" ? "" : cond(t, "route"))],
          ["시험 기준", cond(t, "glp")], ["가이드라인", t.cond.guideline || (guide ? g?.basis ?? "" : "")], ["소요 기간", t.weeks ? `${t.weeks}주` : ""],
        ]} />
        <Desc t={t} />
      </Sec>
      {p.times.length > 0 && p.groups.length > 0 && (
        <Sec title="채혈 일정" sub={`${p.times.length}시점, ${how}`}>
          <PkSchema p={p} />
          {diff([p.times, p.collect ?? "serial", p.perPoint], [sp?.times, sp?.collect ?? "serial", sp?.perPoint]) && <p className="qp__p"><Mark on>기관 표준 {sp!.times.length}시점, {PK_COLLECT.find(([k]) => k === (sp!.collect ?? "serial"))![1]}</Mark></p>}
        </Sec>
      )}
      {p.groups.length > 0 && (
        <Sec title="군 구성" sub={`${p.groups.length}군, ${heads}마리`}>
          <table className="qp__t">
            <thead><tr><th>군</th><th>이름</th><th>투여 경로</th><th>용량</th><th className="r">{p.collect === "terminal" ? "시점당 마리" : "마리"}</th>{p.collect === "terminal" && <th className="r">합계</th>}</tr></thead>
            <tbody>
              {p.groups.map((x, k) => { const s = std.get(x.id); return <tr key={x.id} data-hl={has && !s ? "1" : undefined}><td className="qd__num">G{k + 1}</td><th scope="row">{x.label}</th><td>{x.route || "협의"}</td><td>{x.dose || "협의"}</td><td className="r qd__num"><Mark on={!!s && s.n !== x.n}>{x.n}</Mark></td>{p.collect === "terminal" && <td className="r qd__num">{pkGroupAnimals(x.n, p)}</td>}</tr>; })}
              <tr className="qp__tot"><th scope="row" colSpan={p.collect === "terminal" ? 5 : 4}>합계</th><td className="r qd__num">{heads}</td></tr>
            </tbody>
          </table>
        </Sec>
      )}
      <Sec title="검체와 분석" sub={N ? `${n(N)}검체` : undefined}>
        <Kv rows={[
          ["검체", <Mark key="m" on={diff(p.matrix, sp?.matrix)}>{p.matrix.join(", ")}</Mark>], ["검체 수", pkSampleText(p)],
          ["분석법", p.method ? <Mark on={diff(p.method, sp?.method)}>{p.method === "dev" ? "분석법 개발 포함" : "의뢰자 분석법 사용"}</Mark> : ""],
          ["파라미터", p.params.join(", ")], ["결과물", "검체별 농도, 농도 시간 곡선, 파라미터 표, 보고서"],
        ]} />
      </Sec>
      <Evals title="추가 항목" evals={t.evals.filter((e) => e.on)} />
    </>
  );
}

function OtherDetail({ t, guide }: { t: DocTest; guide: boolean }) {
  const o = t.kd!.other!, g = guideFor(t), ana = o.ana?.use ? o.ana : null;
  const sp = ana ? ANALYSES[ana.key] : undefined;
  const lines = ana ? anaLines(ana, o.n) : [];
  const std = ana ? anaStd(ana) : null, was = std ? new Map(anaLines(std.use, std.n).map((l) => [l.id, l.qty])) : null;
  const items = lines.filter((l) => !/^(qc|report)\|/.test(l.id)), qc = lines.find((l) => l.id === "qc|QC");
  const groups = [...new Set(items.map((l) => l.group))];
  const qty = (l: AnaLine) => (l.unit === "1식" || l.unit === "1부" ? l.unit : n(l.qty));
  return (
    <>
      <Sec title="시료">
        {guide && g && <p className="qp__p">{g.what}</p>}
        <Kv rows={[
          ["시료", o.sample || (o.n ? "협의" : "")], [sp?.n || "검체 수", o.n ? <Mark on={!!std && std.n !== o.n}>{n(o.n)}</Mark> : ""], [sp?.m ?? "", sp?.m && ana ? n(ana.pick.m) : ""],
          ["동물", inVitro(t) ? "" : cond(t, "species")], ["시험 기준", cond(t, "glp")], ["가이드라인", t.cond.guideline || (guide ? g?.basis ?? "" : "")], ["주요 평가", guide && !items.length ? g?.looks.join(", ") ?? "" : ""], ["소요 기간", t.weeks ? `${t.weeks}주` : ""],
        ]} />
        <Desc t={t} />
      </Sec>
      {items.length > 0 && (
        <Sec title="분석 항목" sub={`${items.length}개`}>
          <table className="qp__t">
            <thead><tr><th>구분</th><th>항목</th><th>단위</th><th className="r">수량</th></tr></thead>
            {groups.map((gr) => {
              const xs = items.filter((l) => l.group === gr);
              return <tbody key={gr}>{xs.map((l, k) => <tr key={l.id}>{k === 0 && <th scope="rowgroup" rowSpan={xs.length}>{gr}</th>}<td><Mark on={!!was && !was.has(l.id)}>{l.label}</Mark></td><td>{l.unit}</td><td className="r qd__num"><Mark on={!!was && was.has(l.id) && was.get(l.id) !== l.qty}>{qty(l)}</Mark></td></tr>)}</tbody>;
            })}
          </table>
        </Sec>
      )}
      <Sec title="분석 방법과 보고">
        <Kv rows={[
          ...(ana ? Object.entries(ana.sheet.basis) as KV[] : []), ["QC", qc ? `${ana!.sheet.qcCycle}, ${qc.free ? "분석비에 포함" : `${n(qc.qty)}회`}` : ""],
          ["결과물", lines.filter((l) => l.id.startsWith("report|")).map((l) => l.label).join(", ") || "결과 보고서"],
        ]} />
      </Sec>
      <Evals title="추가 항목" evals={t.evals.filter((e) => e.on)} />
    </>
  );
}

/** 시험 상세 본문. 효력은 PdPages 가 그린다 */
export function KindDetail({ t, data }: { t: DocTest; data?: DocData }) {
  const guide = data?.visible.guide !== false, k = testKind(t);
  return (
    <>
      {k === "pk" && t.kd?.pk ? <PkDetail t={t} guide={guide} /> : k === "other" && t.kd?.other ? <OtherDetail t={t} guide={guide} /> : <ToxDetail t={t} guide={guide} />}
      <Notes t={t} />
    </>
  );
}
