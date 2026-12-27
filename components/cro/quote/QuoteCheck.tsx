"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { OfflineBan, useOnline } from "@/components/cro/leave-guard";
import { saveStatus } from "@/lib/cro-due";
import { catalogItems, newVariant, type CatalogRow } from "@/lib/catalog";
import { RECOVERY_KEY, isRepeatDose, recoveryLine, recoveryWeeks, tkLines } from "@/lib/companions";
import { bundleCut } from "@/lib/doc-bundle";
import { emptySheet, newPrices, type AnaSheet, type AnaUse } from "@/lib/analysis";
import { emptyOther } from "@/lib/kind-design";
import { dayRange } from "@/lib/pd-quote";
import { AnaPickQ } from "./AnaPick";
import { KindPriceQ, KindTab } from "./KindQ";
import { DaySchema } from "./PdPages";
import { PkSchema, WeekSchema } from "./KindPages";
import {
  NONGLP_LABEL, PRICE_LINE, addParts, adoptStd, askedChanges, blockers, docChecks, enterPrice, enterRate, priceMissing, settleAmount, settleBlank, settleStandard, stdMoved, swapRecovery, type Check,
} from "@/lib/quote-checks";
import { defaultRates, docTotals, kindRows, kindSummary, pkRates, testKind, testLines, type DocData, type DocHead, type DocTest, type Rate } from "@/lib/quote-doc";
import type { DetailLine } from "@/lib/detail-quote";
import { docNoText, revDiff } from "@/lib/quote-revs";
import { ROUND_UNITS } from "@/lib/quote-rules";

/**
 * 확인할 곳 (12-17 시안 2번 "확인 카드형"). 왼쪽은 처리할 곳, 오른쪽은 합계.
 * 처리한 곳도 이 화면을 나갈 때까지 남겨 둔다 (다시 고칠 수 있게).
 * 저장은 견적서 편집과 같은 PUT /api/cro/docs/[id]. "표준가로 저장"은 미리보기로 넘어갈 때 시험 표준에 적는다.
 */

const n = (v: number) => v.toLocaleString("ko-KR");
const signed = (v: number) => (v > 0 ? `+${n(v)}` : v < 0 ? `-${n(-v)}` : "0");
const toNum = (s: string) => { const d = s.replace(/[^\d]/g, "").slice(0, 11); return d ? Number(d) : null; };
const real = (x: string) => !!x && !x.startsWith("해당 없음") && !x.startsWith("in vitro");
/** 시험 한 줄 설명. 독성은 동물종·경로, 나머지는 그 갈래의 설계 */
const condText = (t: DocTest) => (testKind(t) === "tox" ? [t.cond.species, t.cond.route, t.cond.glp] : [t.cond.species, kindSummary(t), testKind(t) === "pk" ? t.cond.glp : ""]).filter(real).join(" · ");

type Props = { head: DocHead; initial: DocData; catalog: CatalogRow[]; /** 기관의 개별 분석 단가 */ sheets: Record<string, AnaSheet>; rates: Record<string, Rate[]>; /** 수정 견적이면 앞 견적서 */ prev?: { no: string; data: DocData } | null; /** 의뢰자가 2차로 더한 조건 */ asked?: { lines: DetailLine[]; note: string } | null; readOnly?: boolean };

export function QuoteCheck({ head, initial, catalog, sheets, rates, prev = null, asked = null, readOnly = false }: Props) {
  const router = useRouter();
  const [data, setData] = useState(initial);
  const [saved, setSaved] = useState<"saved" | "saving" | "failed">("saved");
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [keep, setKeep] = useState<Record<string, boolean>>({});
  // 이 화면에서 금액을 넣은 시험은 처리한 뒤에도 표에 남긴다
  const [seen] = useState(() => new Set(docChecks(initial).filter((c) => c.kind === "price").map((c) => c.uid)));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const timer = useRef(0);
  const rev = useRef(0);

  const put = (d: DocData) => fetch(`/api/cro/docs/${head.id}`, {
    method: "PUT", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ client: head.client, substance: head.substance, issuedOn: head.issuedOn, validUntil: head.validUntil, memo: head.memo, data: d }),
  }).then((r) => r.ok).catch(() => false);
  const save = async (d: DocData) => {
    const mine = ++rev.current;
    window.clearTimeout(timer.current);
    setSaved("saving");
    const ok = await put(d);
    if (mine === rev.current) { setSaved(ok ? "saved" : "failed"); if (ok) setSavedAt(Date.now()); }
    return ok;
  };
  const set = (f: (d: DocData) => DocData) => {
    if (readOnly) return;
    const next = f(data);
    setData(next);
    rev.current++;
    setSaved("saving");
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void save(next), 800);
  };
  useEffect(() => () => window.clearTimeout(timer.current), []);
  useEffect(() => {
    if (saved === "saved") return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [saved]);
  /** 펼쳐 둔 분석 시험. 비우면 아직 확인하지 않은 첫 시험 */
  const [anaAt, setAnaAt] = useState<string | null>(null);
  /** 펼친 약동학 시험. 비우면 금액이 없는 첫 시험 */
  const [pkAt, setPkAt] = useState<string | null>(null);
  const online = useOnline();

  const checks = useMemo(() => docChecks(data), [data]);
  const totals = useMemo(() => docTotals(data), [data]);
  const byUid = new Map(data.tests.map((t) => [t.uid, t]));
  // 이름이 같은 시험이 둘 이상이면 동물종을 붙여 구분한다
  const nameOf = (t: DocTest) => (t.cond.species && data.tests.some((x) => x.uid !== t.uid && x.title === t.title) ? `${t.title} · ${t.cond.species}` : t.title);
  const byKey = useMemo(() => { const m = new Map<string, CatalogRow[]>(); for (const c of catalog) m.set(c.item_key, [...(m.get(c.item_key) ?? []), c]); return m; }, [catalog]);
  const ctx = useMemo(() => ({ byKey, rates: new Map(Object.entries(rates)) }), [byKey, rates]);

  const priceSeen = data.tests.filter((t) => seen.has(t.uid) || checks.some((c) => c.uid === t.uid && c.kind === "price"));
  // 금액이 나오는 자리가 갈래마다 다르다: 개별 분석은 항목·수량, 약동학은 채혈 설계, 효력은 모델 설계, 독성은 표준가 한 칸
  const byItem = priceSeen.filter((t) => t.kd?.other?.ana?.use), priced = priceSeen.filter((t) => testKind(t) === "tox" || (testKind(t) === "other" && !t.kd?.other?.ana?.use));
  const pks = data.tests.filter((t) => testKind(t) === "pk" && t.kd?.pk), pds = data.tests.filter((t) => testKind(t) === "pd" && t.kd?.pd);
  const openPrice = (ts: DocTest[]) => ts.filter((t) => checks.some((c) => c.uid === t.uid && c.kind === "price" && !c.done)).length;
  const priceLeft = checks.filter((c) => c.kind === "price" && !c.done).length;
  const diffs = checks.filter((c) => c.kind === "diff");
  const blanks = uniqBlanks(checks.filter((c) => c.kind === "blank"), byUid);
  const mixed = checks.filter((c) => c.kind === "mixed");
  // 추가·차감 단가가 없던 줄. 단가를 넣어도 이 화면에서는 남겨 둔다
  const [rateSeen, setRateSeen] = useState<string[]>([]);
  const openRates = checks.filter((c) => c.kind === "rate"), openIds = openRates.map((c) => c.id);
  const gapIds = [...rateSeen, ...openIds.filter((x) => !rateSeen.includes(x))];
  const setT = (uid: string) => (p: Partial<DocTest> | ((t: DocTest) => DocTest)) => set((d) => ({ ...d, tests: d.tests.map((t) => (t.uid === uid ? (typeof p === "function" ? p(t) : { ...t, ...p }) : t)) }));
  const left = priceLeft + openRates.length + diffs.filter((c) => !c.done).length + blanks.filter((c) => !c.done).length;
  // 의뢰자가 적은 상세 요청. 없으면 기관 표준 그대로 보내는 요청이다 (2026-12-24)
  const wanted = useMemo(() => askedChanges(data), [data]);
  const stdOnly = !!head.inviteId && !wanted.length && !asked;
  const stop = blockers(data);
  const diff = useMemo(() => (prev ? revDiff(prev.data, data) : null), [prev, data]);
  const no = docNoText(head);
  const adjust = data.tests.reduce((a, t) => a + changesOf(t, data).reduce((x, l) => x + l.amount, 0), 0);
  const round = data.rules?.round;
  // 분석 항목에서 새로 적은 단가는 끄지 않는 한 시험 표준에도 저장한다 (12-05 "기본 켬")
  const anaNew = (t: DocTest) => { const a = t.kd?.other?.ana; return a?.use ? Object.keys(newPrices(a.key, sheets[a.key] ?? emptySheet(a.key), a.sheet)).length : 0; };
  const anaSave = data.tests.filter((t) => (keep[t.uid] ?? true) && anaNew(t) > 0);
  // 새로 넣은 추가·차감 단가는 끄지 않는 한 시험 표준의 단가표에도 저장한다
  const rateSave = data.tests.map((t) => ({ t, ids: rateSeen.filter((x) => x.startsWith(`${t.uid}:rate:`) && (keep[x] ?? true)).map((x) => x.slice(`${t.uid}:rate:`.length)).filter((id) => t.catalogId && t.rates.some((r) => r.id === id && r.add != null)) })).filter((x) => x.ids.length);
  const toSave = priced.filter((t) => keep[t.uid] && canKeep(t, byKey) && amountOf(t));

  const preview = async () => {
    setBusy(true); setErr("");
    if (!(await save(data))) { setBusy(false); setErr("견적서를 저장하지 못했어요. 네트워크를 확인하고 다시 시도해 주세요."); return; }
    for (const t of toSave) {
      if (!(await keepPrice(t, amountOf(t)!, byKey))) { setBusy(false); setErr(`${t.title} 금액을 시험 표준에 저장하지 못했어요. 다시 시도하거나 저장 표시를 끄고 넘어가 주세요.`); return; }
    }
    for (const { t, ids } of rateSave) {
      if (!(await keepRates(t, ids))) { setBusy(false); setErr(`${t.title} 단가를 단가표에 저장하지 못했어요. 다시 시도하거나 저장 표시를 끄고 넘어가 주세요.`); return; }
    }
    for (const t of anaSave) {
      const a = t.kd!.other!.ana!;
      const r = await fetch("/api/cro/std-sheets", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: "analysis-add", key: a.key, data: a.sheet }) }).catch(() => null);
      if (!r?.ok) { setBusy(false); setErr(`${t.title} 단가를 시험 표준에 저장하지 못했어요. 다시 시도하거나 저장 표시를 끄고 넘어가 주세요.`); return; }
    }
    router.push(`/cro/docs/${head.id}/fill?step=review`);
  };

  return (
    <div className="qc">
      <header className="ph">
        <div>
          <h1>{prev ? "수정 견적 " : ""}{left ? `확인할 곳 ${left}곳` : stdOnly ? "표준 견적서 그대로" : "확인할 곳 없음"}</h1>
          <p>{[head.client, head.substance, no].filter(Boolean).join(" · ")}</p>
          {head.inviteId && !prev && <p className="qc__case">{wanted.length ? `의뢰자가 적은 조건 ${wanted.length}곳을 기관 표준에 반영했어요.` : "의뢰자가 시험만 골랐어요. 기관 표준 그대로예요."}</p>}
        </div>
        <span role="status" className="qc__sv">{readOnly ? "읽기 전용" : saveStatus(saved, savedAt)}</span>
      </header>
      {!readOnly && (saved === "failed" || !online) && <OfflineBan savedAt={savedAt} onRetry={() => void save(data)} />}
      <div className="qc__grid">
        <div className="qc__main">
          {asked && (asked.lines.length > 0 || asked.note) && (
            <section className="card card--pad" aria-labelledby="qc-asked">
              <Head id="qc-asked" title="의뢰자가 더한 조건" count={asked.lines.length} left={0} unit="건" />
              <dl className="qc__asked">
                {asked.lines.map((x) => <div key={x.key}><dt>{[x.group, x.label].filter(Boolean).join(" ")}</dt><dd>{x.was && <s>{x.was}</s>} {x.now}</dd></div>)}
                {asked.note && <div><dt>추가 내용</dt><dd>{asked.note}</dd></div>}
              </dl>
            </section>
          )}
          {prev && diff && (
            <section className="card card--pad" aria-labelledby="qc-rev">
              <Head id="qc-rev" title={`${prev.no}에서 바뀐 시험`} count={diff.rows.length} left={0} unit="건" />
              {diff.rows.length > 0 ? (
                <table className="qc__rev tnum">
                  <thead><tr><th>시험</th><th>이전</th><th>이번</th></tr></thead>
                  <tbody>{diff.rows.map((r) => <tr key={r.key}><td>{r.title}{r.before === null ? <small>추가</small> : r.after === null ? <small>제외</small> : null}</td><td>{r.before === null ? "없음" : n(r.before)}</td><td>{r.after === null ? "없음" : r.after > 0 ? n(r.after) : "금액 없음"}</td></tr>)}</tbody>
                </table>
              ) : <p className="qc__muted">금액 차이 없음</p>}
            </section>
          )}
          {priced.length > 0 && (
            <section className="card card--pad" aria-labelledby="qc-price">
              <Head id="qc-price" title="금액이 없는 시험" count={priced.length} left={openPrice(priced)} unit="건" />
              <div className="qc__rows">
                <div className="qc__row qc__row--h" aria-hidden="true"><span>시험</span><span>지난 견적</span><span>이번 금액</span><span>다음에도 쓰기</span></div>
                {priced.map((t) => {
                  const last = lastOf(t, byKey);
                  const alt = t.role === "recovery" ? otherRecovery(t, byUid.get(t.partOf ?? ""), byKey) : [];
                  const at = amountOf(t);
                  return (
                    <div key={t.uid} className="qc__row" data-open={at ? undefined : "1"}>
                      <div className="qc__name">
                        <b>{t.title}</b>
                        <small>{[t.partOf ? byUid.get(t.partOf)?.title : "", condText(t)].filter(Boolean).join(" · ")}</small>
                        {alt.map((w) => (
                          <button key={w} type="button" className="b2 bsm" disabled={readOnly} onClick={() => set((d) => { const host = d.tests.find((x) => x.uid === t.partOf); return host ? swapRecovery(d, t.uid, recoveryLine(ctx, host, w)) : d; })}>기관 표준 {w}주로 견적</button>
                        ))}
                      </div>
                      <span className="qc__last tnum"><i>지난 견적</i>{last ? `${n(last.amount)}원${last.at ? ` (${last.at.slice(0, 10)})` : ""}` : "없음"}</span>
                      {t.kd?.other?.perSample ? (
                        <label className="qc__unit"><Won label={`${t.title} 검체 수`} unit="검체" value={t.kd.other.n || null} disabled={readOnly} onChange={(v) => setT(t.uid)((x) => ({ ...x, kd: { ...x.kd, other: { ...(x.kd?.other ?? emptyOther()), n: v ?? 0 } } }))} /></label>
                      ) : <Won label={`${t.title} 금액`} value={at} disabled={readOnly} onChange={(v) => set((d) => enterPrice(d, t.uid, v))} />}
                      {canKeep(t, byKey) ? (
                        <label className="qc__keep"><input type="checkbox" checked={!!keep[t.uid]} disabled={readOnly} onChange={(e) => setKeep((k) => ({ ...k, [t.uid]: e.target.checked }))} />{t.catalogId ? "표준가로 저장" : "시험 표준에 추가"}</label>
                      ) : <Link className="qc__lk" href={`/cro/catalog?item=${encodeURIComponent(t.itemKey)}`}>시험 표준 열기</Link>}
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {pds.length > 0 && (
            <section className="card card--pad" aria-labelledby="qc-pd">
              <Head id="qc-pd" title="효력시험 설계" count={pds.length} left={openPrice(pds)} unit="건" />
              {pds.map((t) => {
                const d = t.kd!.pd!, r = dayRange(d), missing = priceMissing(t), rows = kindRows(t) ?? [];
                return (
                  <div key={t.uid} className="qc__kind" data-open={missing ? "1" : undefined}>
                    <div className="qc__kindh"><div><b>{nameOf(t)}</b><small>{condText(t)}</small></div><Link className="b2 bsm" href={`/cro/docs/${head.id}/fill?step=detail&test=${t.uid}`}>설계 고치기</Link></div>
                    {(t.orig?.lines.length ?? 0) > 0 && <p className="qc__muted">요청: {t.orig!.lines.map(([, v]) => v).join(" · ")}</p>}
                    <div className="qc__draw">{r ? <DaySchema days={d.days!} /> : t.phases.length > 0 && t.weeks ? <WeekSchema phases={t.phases} weeks={t.weeks} /> : <p className="qc__muted">일정 없음</p>}</div>
                    <ul className="qc__groups">{d.groups.map((g, i) => <li key={g.id}><span>G{i + 1} {g.label}</span><span className="tnum">{g.n}마리</span></li>)}</ul>
                    {missing && !t.prices ? <KindPriceQ t={t} k="pd" readOnly={readOnly} set={setT(t.uid)} />
                      : <dl className="qc__cost">{rows.map((x) => <div key={x.label}><dt>{x.label}</dt><dd className="tnum">{x.amount ? `${n(x.amount)}원` : "없음"}</dd></div>)}</dl>}
                    {missing && <label className="qc__lump"><span>시험 금액을 1식으로 넣기</span><Won label={`${t.title} 1식 금액`} value={amountOf(t)} disabled={readOnly} onChange={(v) => set((x) => enterPrice(x, t.uid, v))} /></label>}
                  </div>
                );
              })}
            </section>
          )}

          {pks.length > 0 && (
            <section className="card card--pad" aria-labelledby="qc-pk">
              <Head id="qc-pk" title="채혈 설계" count={pks.length} left={openPrice(pks)} unit="건" />
              {pks.map((t) => {
                const missing = priceMissing(t), on = pkAt ? pkAt === t.uid : missing && pks.find(priceMissing)?.uid === t.uid;
                return (
                  <div key={t.uid} className="qc__kind" data-open={missing ? "1" : undefined}>
                    <div className="qc__kindh"><div><b>{nameOf(t)}</b><small>{condText(t) || "설계 없음"}</small></div><span className="tnum">{missing ? "금액 없음" : `${n(testLines(t, data.rules).total)}원`}</span><button type="button" className="b2 bsm" aria-expanded={on} onClick={() => setPkAt(on ? "none" : t.uid)}>{on ? "접기" : "설계 고치기"}</button></div>
                    {(t.orig?.lines.length ?? 0) > 0 && <p className="qc__muted">요청: {t.orig!.lines.map(([, v]) => v).join(" · ")}</p>}
                    {t.kd!.pk!.groups.length > 0 && t.kd!.pk!.times.length > 0 && <div className="qc__draw"><PkSchema p={t.kd!.pk!} /></div>}
                    {on && (
                      <div className="qc__form">
                        <KindTab tab="pk-groups" t={t} readOnly={readOnly} set={setT(t.uid)} />
                        <KindTab tab="pk-sample" t={t} readOnly={readOnly} set={setT(t.uid)} />
                        <KindTab tab="pk-assay" t={t} readOnly={readOnly} set={setT(t.uid)} />
                        <KindPriceQ t={t} k="pk" readOnly={readOnly} set={setT(t.uid)} />
                      </div>
                    )}
                  </div>
                );
              })}
            </section>
          )}

          {gapIds.length > 0 && (
            <section className="card card--pad" aria-labelledby="qc-rate">
              <Head id="qc-rate" title="추가·차감 단가가 없는 변경" count={gapIds.length} left={openRates.length} unit="건" />
              {gapIds.map((x) => {
                const [uid, , ...rest] = x.split(":"), rid = rest.join(":"), t = byUid.get(uid);
                if (!t) return null;
                const l = testLines(t).lines.find((y) => (y.gap?.rateId ?? y.kind) === rid || t.rates.find((r) => r.id === rid)?.label === y.item);
                const r = t.rates.find((y) => y.id === rid), unit = l?.gap?.unit ?? r?.unit ?? "";
                if (!l) return null;
                return (
                  <div key={x} className="qc__rate" data-open={openIds.includes(x) ? "1" : undefined}>
                    <div className="qc__name"><b>{nameOf(t)}</b><small>{l.item} {l.was} → {l.now}</small></div>
                    <label className="qc__unit"><span>{unit}당</span><Won label={`${t.title} ${l.item} ${unit}당 단가`} value={r?.add ?? null} disabled={readOnly} onChange={(v) => { setRateSeen((s) => (s.includes(x) ? s : [...s, x])); set((d) => enterRate(d, uid, rid, unit, v)); }} /></label>
                    <span className="tnum qc__amt">{l.gap ? "금액 없음" : `${signed(l.amount)}원`}</span>
                    {t.catalogId && <label className="qc__keep"><input type="checkbox" checked={keep[x] ?? true} disabled={readOnly} onChange={(e) => setKeep((k) => ({ ...k, [x]: e.target.checked }))} />단가표에도 저장</label>}
                  </div>
                );
              })}
            </section>
          )}

          {byItem.length > 0 && (
            <section className="card card--pad" aria-labelledby="qc-ana">
              <Head id="qc-ana" title="분석 항목" count={byItem.length} left={openPrice(byItem)} unit="건" />
              {byItem.map((t) => {
                const o = t.kd!.other!, missing = priceMissing(t);
                const setAna = (ana: AnaUse, k: number) => set((d) => ({ ...d, tests: d.tests.map((x) => (x.uid === t.uid ? { ...x, kd: { ...x.kd, other: { ...x.kd!.other!, n: k, ana } } } : x)) }));
                // 한 번에 한 시험만 펼친다. 확인하면 다음 시험이 열린다
                const next = byItem.find((x) => !x.kd!.other!.ana!.ok)?.uid;
                if (t.uid !== (anaAt ?? next)) return (
                  <div key={t.uid} className="qc__fold"><b>{t.title}</b><span className="tnum">{missing ? "금액 없음" : `${n(testLines(t, data.rules).total)}원`}</span><button type="button" className="b2 bsm" onClick={() => setAnaAt(t.uid)}>{o.ana!.ok ? "고치기" : "열기"}</button></div>
                );
                return (
                  <div key={t.uid} className="qc__ana">
                    <h3>{t.title}</h3>
                    {(t.orig?.lines.length ?? 0) > 0 && <p className="qc__muted">{t.orig!.lines.map(([, v]) => v).join(" · ")}</p>}
                    <AnaPickQ use={o.ana!} n={o.n} uid={t.uid} samples0={t.orig?.samples} readOnly={readOnly} onChange={(ana, k) => setAna({ ...ana, ok: false }, k)} />
                    {anaNew(t) > 0 && <label className="qc__keep"><input type="checkbox" checked={keep[t.uid] ?? true} disabled={readOnly} onChange={(e) => setKeep((k) => ({ ...k, [t.uid]: e.target.checked }))} />새 단가 {anaNew(t)}개 시험 표준에도 저장</label>}
                    <button type="button" className="b2 bsm" disabled={readOnly || missing} onClick={() => { setAna({ ...o.ana!, ok: true }, o.n); setAnaAt(null); }}>항목 확인</button>
                  </div>
                );
              })}
            </section>
          )}

          {diffs.length > 0 && (
            <section className="card card--pad" aria-labelledby="qc-diff">
              <Head id="qc-diff" title="기준과 다른 조건" count={diffs.length} left={diffs.filter((c) => !c.done).length} unit="건" />
              {diffs.map((c) => <Diff key={c.id} c={c} t={byUid.get(c.uid)!} readOnly={readOnly} set={set} />)}
            </section>
          )}

          {blanks.length > 0 && (
            <section className="card card--pad" aria-labelledby="qc-blank">
              <Head id="qc-blank" title={head.rfqNo ? "요청서에서 빈 조건" : "정하지 않은 조건"} count={blanks.length} left={blanks.filter((c) => !c.done).length} unit="건" />
              {blanks.map((c) => {
                const t = byUid.get(c.uid)!;
                return (
                  <div key={c.id} className="qc__item" data-open={c.done ? undefined : "1"}>
                    <p>{c.key === "route" ? null : <b>{nameOf(t)}</b>} {c.label}</p>
                    <div className="qc__opts" role="group" aria-label={`${nameOf(t)} ${c.label}`}>{blankOptions(c, t, data, byKey).map((o) => (
                      <button key={o.label} type="button" className="b2 bsm" aria-pressed={o.on} disabled={readOnly} onClick={() => set((d) => pickBlank(d, c, o.value, ctx))}>{o.label}{o.price != null && <span className="tnum">{n(o.price)}원</span>}</button>
                    ))}</div>
                  </div>
                );
              })}
            </section>
          )}

          {mixed.length > 0 && (
            <section className="card card--pad" aria-labelledby="qc-mixed">
              <Head id="qc-mixed" title="표준가에 섞인 시험" count={mixed.length} left={0} unit="건" />
              {mixed.map((c) => <div key={c.id} className="qc__item"><p><b>{byUid.get(c.uid)!.title}</b> 표준가에 {c.label} {c.key === "recovery" ? c.std : ""} 포함</p><Link className="b2 bsm" href={`/cro/catalog?item=${encodeURIComponent(byUid.get(c.uid)!.itemKey)}`}>시험 표준에서 나누기</Link></div>)}
            </section>
          )}

          <section className="card card--pad" aria-labelledby="qc-lines">
            <div className="qc__h"><h2 id="qc-lines">견적서 시험 <span>{data.tests.length}건</span></h2><Link className="qc__lk" href={`/cro/docs/${head.id}`}>전체 견적서</Link></div>
            <ul className="qc__lines">
              {data.tests.map((t) => {
                const l = testLines(t, data.rules);
                const now = stdMoved(t, rowOf(t, byKey));
                return (
                  <li key={t.uid} data-part={t.partOf ? "1" : undefined}>
                    <div><b>{t.title}</b><small>{condText(t)}</small>{changesOf(t, data).map((x, i) => <small key={i} className="tnum">{x.label} {signed(x.amount)}원</small>)}
                      {now !== null && <small className="tnum">지금 표준가 {n(now)}원 <button type="button" className="qc__lk" disabled={readOnly} onClick={() => set((d) => adoptStd(d, t.uid, now))}>지금 표준가로 바꾸기</button></small>}</div>
                    <span className="tnum">{l.total > 0 ? `${n(l.total)}원` : "금액 없음"}</span>
                  </li>
                );
              })}
            </ul>
            <Link className="b2 bsm" href={`/cro/docs/${head.id}/fill?step=change`}>시험별 설계 고치기</Link>
          </section>
        </div>

        <aside className="card card--pad qc__sum" aria-label="합계">
          <div className="qc__h"><h2>합계</h2><span className={left ? "pill pill--ink" : "pill pill--sf"}>{left ? `${left}건 남음` : "확인 끝"}</span></div>
          <dl>
            <dt>시험 금액</dt><dd className="tnum">{n(totals.sum - adjust)}</dd>
            <dt>조정</dt><dd className="tnum">{signed(adjust)}</dd>
            <dt><label htmlFor="qc-disc">할인</label></dt><dd><Won id="qc-disc" value={data.discount || null} disabled={readOnly} onChange={(v) => set((d) => ({ ...d, discount: v ?? 0 }))} /></dd>
            {data.bundle && <><dt>묶음 {data.bundle.mode === "rate" ? `할인 ${data.bundle.value}%` : "고정가"}</dt><dd className="tnum">{signed(-bundleCut(data.bundle, totals.tests))}</dd></>}
            {round?.unit ? <><dt>절사 ({ROUND_UNITS.find((u) => u.key === round.unit)?.name} 단위{round.at === "test" ? ", 시험마다" : ""})</dt><dd className="tnum">{round.at === "total" ? signed(totals.rounding) : "반영됨"}</dd></> : null}
            <dt>공급가액</dt><dd className="tnum">{n(totals.supply)}</dd>
            <dt>부가세 10%</dt><dd className="tnum">{n(totals.vat)}</dd>
            <dt className="qc__tot">합계</dt><dd className="qc__tot tnum">{n(totals.grand)}원</dd>
          </dl>
          {diff && prev && <p className="qc__muted tnum">{prev.no} 공급가액 {n(diff.before)}원, 차이 {signed(diff.after - diff.before)}원</p>}
          {totals.overLimit && (
            <div className="qc__over">
              <p>할인이 기관 한도 {data.rules?.discountLimit}%를 넘었어요.</p>
              <label htmlFor="qc-why">사유</label>
              <input id="qc-why" className="inp" value={data.discountReason ?? ""} disabled={readOnly} onChange={(e) => { const v = e.target.value.slice(0, 300); set((d) => ({ ...d, discountReason: v })); }} />
            </div>
          )}
          {toSave.length + anaSave.length + rateSave.length > 0 && <p className="qc__muted">시험 표준에 저장 {toSave.length + anaSave.length + rateSave.length}건</p>}
          {!left && stop.map((b) => <p key={b} className="qc__err">{b}</p>)}
          {err && <p role="alert" className="qc__err">{err}</p>}
          <button type="button" className="b1" disabled={readOnly || busy || stop.length > 0} onClick={() => void preview()}>{busy ? "저장 중…" : stdOnly && left === 0 ? "표준 견적서 미리보기" : "미리보기"}</button>
          <Link className="b2" href={head.inviteId ? `/cro/r/${head.inviteId}` : "/cro/docs"}>{head.inviteId ? "받은 요청으로" : "견적서 목록으로"}</Link>
          {/* 견적서를 쓰다 의뢰자에게 물을 수 있게 (2026-12-24) */}
          {head.inviteId && <Link className="btxt" href={`/cro/r/${head.inviteId}/qna`}>질의응답</Link>}
        </aside>
      </div>
    </div>
  );
}

function Head({ id, title, count, left, unit }: { id: string; title: string; count: number; left: number; unit: string }) {
  return <div className="qc__h"><h2 id={id}>{title} <span>{count}{unit}</span></h2>{left > 0 && left < count && <span className="qc__muted">{left}{unit} 남음</span>}</div>;
}

function Won({ id, label, unit = "원", value, disabled, onChange }: { id?: string; label?: string; unit?: string; value: number | null; disabled?: boolean; onChange: (v: number | null) => void }) {
  return <div className="numin qc__won"><input id={id} type="text" inputMode="numeric" aria-label={label} placeholder="0" value={value == null ? "" : n(value)} disabled={disabled} onChange={(e) => onChange(toNum(e.target.value))} /><span>{unit}</span></div>;
}

function Diff({ c, t, readOnly, set }: { c: Check; t: DocTest; readOnly: boolean; set: (f: (d: DocData) => DocData) => void }) {
  const line = t.extras.find((x) => x.id === `d:${c.key}`.slice(0, 40) || (c.key === "nonglp" && x.label === NONGLP_LABEL));
  const [mode, setMode] = useState<"amount" | "std" | null>(c.done ? (line ? "amount" : "std") : null);
  const [sign, setSign] = useState<1 | -1>(line ? (line.amount < 0 ? -1 : 1) : c.key === "nonglp" ? -1 : 1);
  const amount = line ? Math.abs(line.amount) : null;
  return (
    <div className="qc__item" data-open={c.done ? undefined : "1"}>
      <p><b>{t.title}</b> {c.label}<small>요청 {c.asked || "없음"}{c.std ? ` · 기관 기준 ${c.std}` : ""}</small></p>
      <div className="qc__opts" role="group" aria-label={`${t.title} ${c.label}`}>
        <button type="button" className="b2 bsm" aria-pressed={mode === "amount"} disabled={readOnly} onClick={() => { setMode("amount"); if (mode === "std") set((d) => settleAmount(d, c.uid, c, null)); }}>요청대로, 금액 조정</button>
        <button type="button" className="b2 bsm" aria-pressed={mode === "std"} disabled={readOnly} onClick={() => { setMode("std"); set((d) => settleStandard(d, c.uid, c)); }}>기관 기준대로, 고객에게 메모</button>
      </div>
      {mode === "amount" && (
        <div className="qc__opts">
          <div className="seg" role="group" aria-label="더하기 또는 빼기">
            {([1, -1] as const).map((s) => <button key={s} type="button" aria-pressed={sign === s} disabled={readOnly} onClick={() => { setSign(s); if (amount) set((d) => settleAmount(d, c.uid, c, s * amount)); }}>{s === 1 ? "더하기" : "빼기"}</button>)}
          </div>
          <Won label={`${t.title} ${c.label} 조정 금액`} value={amount} disabled={readOnly} onChange={(v) => set((d) => settleAmount(d, c.uid, c, v === null ? null : sign * v))} />
          <button type="button" className="b2 bsm" aria-pressed={c.done && !amount} disabled={readOnly} onClick={() => set((d) => settleAmount(d, c.uid, c, 0))}>금액 차이 없음</button>
        </div>
      )}
    </div>
  );
}

/* ── 값 ── */

type Ctx = { byKey: Map<string, CatalogRow[]>; rates: Map<string, Rate[]> };

/** 같은 분야의 같은 빈칸은 요청서의 한 칸이다. 한 번만 묻는다 */
function uniqBlanks(list: Check[], byUid: Map<string, DocTest>): Check[] {
  const had = new Set<string>();
  return list.filter((c) => { const t = byUid.get(c.uid); const k = `${c.key === "route" ? "" : t?.category}:${c.key}${["recovery", "tk"].includes(c.key) ? c.uid : ""}`; if (had.has(k)) return false; had.add(k); return true; });
}

/** 기준 금액에서 달라진 줄. 약동학·개별 분석은 검체 수 × 단가가 시험 금액이라 직접 넣은 조정만 센다 */
function changesOf(t: DocTest, data: DocData) {
  const own = t.extras.find((x) => x.id === PRICE_LINE)?.label;
  const k = testKind(t);
  return testLines(t, data.rules).lines.filter((l) => !(l.kind === "extra" && l.label === own) && (k === "tox" || k === "pd" || l.kind === "extra" || l.kind === "nonglp"));
}

/** 이번 견적 금액으로 넣은 값 */
function amountOf(t: DocTest): number | null {
  return testKind(t) === "tox" ? t.std.price : t.extras.find((x) => x.id === PRICE_LINE)?.amount ?? null;
}
const rowOf = (t: DocTest, byKey: Map<string, CatalogRow[]>) => (byKey.get(t.itemKey) ?? []).find((c) => c.id === t.catalogId);
function lastOf(t: DocTest, byKey: Map<string, CatalogRow[]>): { amount: number; at: string | null } | null {
  const rows = byKey.get(t.itemKey) ?? [];
  const c = rowOf(t, byKey) ?? rows.find((x) => x.last_amount);
  return c?.last_amount ? { amount: c.last_amount, at: c.last_quoted_at } : null;
}

const ITEMS = new Set(catalogItems().map((x) => x.key));
/** 넣은 금액을 시험 표준에 그대로 적을 수 있는가. 대표가 아닌 동물종·검체당 단가·비용 칸이 따로 있는 표준은 시험 표준 화면에서 고친다 */
function canKeep(t: DocTest, byKey: Map<string, CatalogRow[]>): boolean {
  if (!t.catalogId) return ITEMS.has(t.itemKey);
  const c = rowOf(t, byKey);
  return !!c && c.unit === "total" && !c.kd && (!c.species.length || !t.cond.species || c.species[0] === t.cond.species) && (!c.route || !t.cond.route || c.route === t.cond.route);
}
async function keepPrice(t: DocTest, amount: number, byKey: Map<string, CatalogRow[]>): Promise<boolean> {
  const post = (url: string, body: unknown) => fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then((r) => r.ok).catch(() => false);
  if (t.catalogId) return post("/api/cro/rates", { itemKey: t.itemKey, prices: [{ id: t.catalogId, std_price: amount }] });
  const it = catalogItems().find((x) => x.key === t.itemKey);
  if (!it) return false;
  const weeks = t.role === "recovery" ? parseInt(t.cond.recovery, 10) || null : null;
  return post("/api/cro/catalog", { rows: [newVariant(it, {
    species: t.cond.species ? [t.cond.species] : [], route: t.cond.route || null, routes: t.cond.route ? [t.cond.route] : [], unit: "total", std_price: amount, price_min: amount, weeks: t.weeks ?? null,
    recovery_weeks: weeks, source: "manual", sort: (byKey.get(t.itemKey) ?? []).length,
  })] });
}

/** 새로 넣은 추가·차감 단가를 시험 표준의 단가표에 더한다. 저장된 다른 단가는 그대로 둔다 */
async function keepRates(t: DocTest, ids: string[]): Promise<boolean> {
  const got = (await fetch(`/api/cro/rates?itemKey=${encodeURIComponent(t.itemKey)}`).then((r) => (r.ok ? r.json() : null)).catch(() => null)) as { rates?: Rate[] } | null;
  if (!got?.rates) return false;
  const base = got.rates.length ? got.rates : testKind(t) === "pk" ? pkRates([]) : defaultRates(t.std.groups.length > 0);
  const mine = t.rates.filter((r) => ids.includes(r.id));
  const next = [...base.map((r) => { const m = mine.find((x) => x.id === r.id); return m ? { ...r, add: m.add } : r; }), ...mine.filter((m) => !base.some((r) => r.id === m.id))];
  return fetch("/api/cro/rates", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ itemKey: t.itemKey, rates: next }) }).then((r) => r.ok).catch(() => false);
}

function otherRecovery(t: DocTest, host: DocTest | undefined, byKey: Map<string, CatalogRow[]>): number[] {
  if (!host || t.catalogId) return [];
  return recoveryWeeks(host, byKey).filter((x) => x.price != null && `${x.w}주` !== t.cond.recovery).map((x) => x.w);
}

type Opt = { label: string; value: string; on: boolean; price?: number | null };
function blankOptions(c: Check, t: DocTest, data: DocData, byKey: Map<string, CatalogRow[]>): Opt[] {
  if (c.key === "glp") return ["GLP", "Non-GLP"].map((g) => ({ label: g, value: g, on: c.done && t.cond.glp === g, price: testLines({ ...t, cond: { ...t.cond, glp: g } }, data.rules).total || null }));
  const has = (role: string) => data.tests.find((x) => x.partOf === t.uid && x.role === role);
  const mixed = (t.todos ?? []).some((x) => x.kind === "mixed" && x.key === c.key);
  if (c.key === "recovery" && isRepeatDose(t.category, t.item) && !mixed) {
    const cur = has("recovery");
    return [{ label: "회복시험 없음", value: "", on: c.done && !cur }, ...recoveryWeeks(t, byKey).map((x) => ({ label: `${x.w}주`, value: String(x.w), on: c.done && cur?.cond.recovery === `${x.w}주`, price: x.price }))];
  }
  if (c.key === "tk" && !mixed) return [{ label: "미포함", value: "", on: c.done && !has("tk") }, { label: "포함", value: "tk", on: c.done && !!has("tk") }];
  return [{ label: `${c.std || "기관 기준"}${c.std ? " (기관 기준)" : "대로"}`, value: c.std, on: c.done }];
}
function pickBlank(d: DocData, c: Check, value: string, ctx: Ctx): DocData {
  const mixed = (d.tests.find((x) => x.uid === c.uid)?.todos ?? []).some((x) => x.kind === "mixed" && x.key === c.key);
  if ((c.key !== "recovery" && c.key !== "tk") || mixed) return settleBlank(d, c.uid, c.key, value);
  // 회복시험·TK는 시험마다 따로 정한다 (반복투여가 둘이면 둘 다 묻는다)
  const roles = c.key === "recovery" ? ["recovery"] : ["tk", "validation"];
  const next: DocData = { ...d, tests: d.tests.filter((t) => !(t.partOf === c.uid && t.role && roles.includes(t.role))).map((t) => (t.uid === c.uid ? { ...t, todos: (t.todos ?? []).map((x) => (x.key === c.key && x.kind === "blank" ? { ...x, done: true } : x)) } : t)) };
  const host = next.tests.find((t) => t.uid === c.uid);
  if (!host || !value) return next;
  return addParts(next, host.uid, c.key === "recovery" ? [recoveryLine(ctx, host, Number(value))] : tkLines(ctx, host, new Set(next.tests.map((t) => t.itemKey))));
}
