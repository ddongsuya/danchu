"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  CHECK_KIND_LABEL, COND_LABEL, allowOverLimit, applySaves, buildDraft, condLine, confirmBlank, enterPrice, evaluate, fmt, fmtSigned, keepStandard,
  needsConfirm, quoteNo, setAddToList, setDiscount, setManual, setSaveStd, shownCond, withRo, withYeyo,
  type AdjKey, type CheckKind, type Cond, type CondKey, type Draft, type Eval, type LineEval,
} from "@/lib/quote-lab/engine";
import { ISSUED, SUPPLIER, TODAY } from "@/lib/quote-lab/sample";
import type { Scenario } from "@/lib/quote-lab/situations";
import type { LabState } from "./store";
import { labHref } from "./paths";

type Lab = { state: LabState; update: (f: (s: LabState) => LabState) => void };

const won = (v: number | null | undefined) => (v === null || v === undefined ? "" : `${fmt(v)}원`);
const condValue = (k: CondKey, v: Cond[CondKey]) => (v === null ? "비어 있음" : k === "recoveryWeeks" ? (v === 0 ? "회복군 없음" : `${v}주`) : String(v));

/** 숫자 칸: 쉼표를 붙여 보이고, 바뀔 때마다 숫자로 넘긴다 */
function NumInput({ value, onChange, label, unit = "원", max }: { value: number | null; onChange: (v: number | null) => void; label: string; unit?: string; max?: number }) {
  return (
    <div className="numin ql-num">
      <input
        inputMode="numeric" aria-label={label} placeholder="0" value={value === null ? "" : fmt(value)}
        onChange={(ev) => {
          let d = ev.target.value.replace(/[^\d]/g, "").slice(0, 12);
          if (d && max !== undefined && Number(d) > max) d = String(max);
          onChange(d ? Number(d) : null);
        }}
      />
      <span>{unit}</span>
    </div>
  );
}

/* ── 1. 받은 요청 ─────────────────────────────── */

export function InboxView({ sid, sc, e }: { sid: string; sc: Scenario; e: Eval }) {
  const r = sc.request;
  const open = e.checks.length;
  return (
    <div className="ql-screen">
      <header className="ph">
        <div>
          <h1>{r.client} 요청</h1>
          <p>{r.product} · {r.receivedOn}에 받음</p>
        </div>
      </header>
      <section className="card card--pad ql-sec">
        <h2>요청서에 적힌 시험</h2>
        <ul className="ql-req">
          {r.tests.map((t) => (
            <li key={t.name}>
              <b>{t.name}</b>
              <span className="ql-req__cond">
                {(Object.keys(COND_LABEL) as CondKey[]).map((k) => (
                  <span key={k} data-blank={t.cond[k] === null ? "1" : "0"}>{COND_LABEL[k]} {condValue(k, t.cond[k])}</span>
                ))}
              </span>
            </li>
          ))}
        </ul>
        {(r.tk || r.formulation) && (
          <p className="ql-flags">{r.tk && <span className="tag">TK 병행</span>}{r.formulation && <span className="tag">조제물분석 포함</span>}</p>
        )}
      </section>
      <section className="card card--pad ql-sec">
        <h2>만들어진 견적서 초안</h2>
        <p className="ql-muted">요청서를 열 때 기관 시험 목록과 계산 규칙으로 만들었어요. 시험 {e.lines.length}줄, 확인할 곳 {open}곳이에요.</p>
        <ul className="ql-lines">
          {e.lines.map((l) => (
            <li key={l.line.id}>
              <div>
                <b>{l.line.name}</b>
                <span className="ql-muted">{condLine(shownCond(l)) || "조건 없음"}</span>
                {l.line.attachedBy && <span className="ql-attached">함께 붙음: {l.line.attachedBy}</span>}
                {l.line.reqName && l.line.reqName !== l.line.name && <span className="ql-attached">요청서 이름: {l.line.reqName}</span>}
              </div>
              <span className="ql-amt">{l.total !== null ? won(l.total) : <span className="cmp-gap">확인할 곳</span>}</span>
            </li>
          ))}
        </ul>
        <div className="ql-total"><span>지금 계산된 합계 (VAT 별도 전)</span><b>{won(e.totals.supply)}</b></div>
      </section>
      <div className="ql-acts">
        {open ? <Link className="b1" href={labHref(sid, "check")}>확인할 곳 {open}곳 처리하기</Link> : <Link className="b1" href={labHref(sid, "send")}>미리보기</Link>}
        {open ? null : <Link className="b2" href={labHref(sid, "check")}>금액과 할인 보기</Link>}
      </div>
    </div>
  );
}

/* ── 2. 확인할 곳 ─────────────────────────────── */

type Item = { id: string; kind: CheckKind; open: boolean; l: LineEval; key?: CondKey | AdjKey; detail: string };

/** 확인할 곳과 이미 처리한 곳을 함께 모은다 (처리해도 카드가 사라지지 않아야 저장 칸을 다시 고를 수 있다) */
function items(e: Eval): Item[] {
  const out: Item[] = [];
  const detailOf = (id: string) => e.checks.find((c) => c.id === id)?.detail;
  for (const l of e.lines) {
    const id = l.line.id;
    if (l.baseFrom !== "std") out.push({ id: `${id}:price`, kind: "price", open: l.base === null, l, detail: detailOf(`${id}:price`) ?? (l.std ? "시험 목록에 금액이 비어 있어 이번 견적서에서 넣었어요." : "시험 목록에 없던 시험이라 이번 견적서에서 금액을 넣었어요.") });
    for (const a of l.adjs.filter((x) => !x.rule)) out.push({ id: `${id}:${a.key}`, kind: "diff", open: a.amount === null, l, key: a.key, detail: detailOf(`${id}:${a.key}`) ?? diffText(l, a.key) });
    for (const k of l.line.keepStd) out.push({ id: `${id}:${k}`, kind: "diff", open: false, l, key: k, detail: diffText(l, k) });
    for (const k of l.line.blanks) out.push({ id: `${id}:blank:${k}`, kind: "blank", open: !l.line.confirmed.includes(k), l, key: k, detail: detailOf(`${id}:blank:${k}`) ?? `요청서에 적혀 있지 않던 칸이에요. ${withRo(condValue(k, l.line.cond[k]))} 확인했어요.` });
  }
  return out;
}

function diffText(l: LineEval, key: AdjKey) {
  const k: CondKey = key === "recovery" ? "recoveryWeeks" : "glp";
  return `기관 기준은 ${condValue(k, l.std?.cond[k] ?? null)}, 요청서는 ${withYeyo(condValue(k, l.line.cond[k]))}.`;
}

const KINDS: CheckKind[] = ["price", "diff", "blank"];

export function CheckView({ sid, sc, e, lab }: { sid: string; sc: Scenario; e: Eval; lab: Lab }) {
  const set = (f: (d: Draft) => Draft) => lab.update((s) => ({ ...s, draft: f(s.draft), done: false }));
  const [kept, setKept] = useState(false);
  const all = items(e);
  const t = e.totals;
  const limit = sc.rules.discountLimitPct;
  return (
    <div className="ql-screen">
      <header className="ph">
        <div>
          <h1>{e.checks.length ? `확인할 곳 ${e.checks.length}곳` : "확인할 곳을 모두 처리했어요"}</h1>
          <p>{sc.request.client} · {sc.request.product}. 기관 기준과 다르거나 비어 있는 곳만 모았어요.</p>
        </div>
      </header>

      {KINDS.map((k) => {
        const list = all.filter((x) => x.kind === k);
        if (!list.length) return null;
        const left = list.filter((x) => x.open).length;
        return (
          <section key={k} className="ql-sec">
            <h2 className="ql-h2">{CHECK_KIND_LABEL[k]} <span className="ql-muted">{left ? `${left}곳 남음` : "모두 처리함"}</span></h2>
            <div className="ql-cards">
              {list.map((it) => <CheckCard key={it.id} it={it} set={set} sc={sc} lab={lab} />)}
            </div>
          </section>
        );
      })}

      <section className="card card--pad ql-sec">
        <h2>견적서 줄</h2>
        <LineTable e={e} />
      </section>

      <section className="card card--pad ql-sec">
        <h2>할인</h2>
        <div className="ql-disc">
          <div className="seg" role="group" aria-label="할인 방식">
            <button type="button" aria-pressed={lab.state.draft.discount.kind === "amount"} onClick={() => set((d) => setDiscount(d, { kind: "amount", value: 0 }))}>금액</button>
            <button type="button" aria-pressed={lab.state.draft.discount.kind === "pct"} onClick={() => set((d) => setDiscount(d, { kind: "pct", value: 0 }))}>비율</button>
          </div>
          <NumInput
            key={lab.state.draft.discount.kind}
            label={lab.state.draft.discount.kind === "pct" ? "할인 비율" : "할인 금액"}
            unit={lab.state.draft.discount.kind === "pct" ? "%" : "원"}
            max={lab.state.draft.discount.kind === "pct" ? 100 : undefined}
            value={lab.state.draft.discount.value || null}
            onChange={(v) => set((d) => setDiscount(d, { kind: d.discount.kind, value: v ?? 0 }))}
          />
          {t.discount > 0 && <span className="ql-muted">시험 금액의 약 {t.discountPct.toFixed(1)}%</span>}
        </div>
        {t.overLimit && <p className="note note--warn ql-gap">할인이 기관 한도 {limit}%를 넘어요. 보낼 때 한 번 더 확인해요.</p>}
      </section>

      <section className="card card--pad ql-sec">
        <h2>계산 순서</h2>
        <Steps e={e} />
      </section>

      {!e.ready && (
        <div className="note note--warn ql-sec" role="status">
          <div>{e.blockers.map((b) => <p key={b}>{b}</p>)}</div>
        </div>
      )}
      {kept && <p className="note note--ok ql-sec" role="status">초안으로 두었어요. 새로고침하거나 다시 열어도 넣은 내용이 남아 있어요.</p>}
      <div className="ql-acts">
        {e.ready ? <Link className="b1" href={labHref(sid, "send")}>미리보기</Link> : <button type="button" className="b1" disabled>미리보기 (확인할 곳을 먼저 처리)</button>}
        <button type="button" className="b2" onClick={() => { lab.update((s) => s); setKept(true); }}>초안으로 두기</button>
      </div>
    </div>
  );
}

function CheckCard({ it, set, sc, lab }: { it: Item; set: (f: (d: Draft) => Draft) => void; sc: Scenario; lab: Lab }) {
  const l = it.l;
  const id = l.line.id;
  const title = it.kind === "price" ? l.line.name : `${l.line.name} · ${COND_LABEL[it.key === "recovery" ? "recoveryWeeks" : it.key === "nonGlp" ? "glp" : (it.key as CondKey)]}`;
  return (
    <article className="card card--pad ql-chk" data-open={it.open ? "1" : "0"}>
      <div className="ql-chk__h">
        <b>{it.open && <span className="ql-dot" aria-hidden="true" />}{title}</b>
        <span className={it.open ? "pill pill--warn" : "pill pill--ok"}>{it.open ? "확인 필요" : "처리함"}</span>
      </div>
      <p className="ql-chk__d">{it.detail}</p>
      {it.kind === "price" && <PriceFix l={l} set={set} />}
      {it.kind === "diff" && <DiffFix l={l} adj={it.key as AdjKey} set={set} sc={sc} lab={lab} />}
      {it.kind === "blank" && <BlankFix l={l} k={it.key as CondKey} set={set} id={id} />}
    </article>
  );
}

function PriceFix({ l, set }: { l: LineEval; set: (f: (d: Draft) => Draft) => void }) {
  const id = l.line.id;
  return (
    <div className="ql-fix">
      <label className="ql-field"><span>이번 견적 금액</span><NumInput label={`${l.line.name} 금액`} value={l.line.entered} onChange={(v) => set((d) => enterPrice(d, id, v))} /></label>
      {l.std?.last ? <p className="ql-muted">지난 견적 {won(l.std.last)}</p> : null}
      {l.std ? (
        <label className="ql-cb"><input type="checkbox" checked={l.line.saveStd} onChange={(ev) => set((d) => setSaveStd(d, id, ev.target.checked))} /> 표준가로도 저장 <span className="ql-muted">(보낸 뒤 다음 견적부터 이 금액이 들어가요)</span></label>
      ) : (
        <>
          <label className="ql-cb"><input type="checkbox" checked={l.line.addToList} onChange={(ev) => set((d) => setAddToList(d, id, ev.target.checked))} /> 기관 시험 목록에 더하기</label>
          {l.line.addToList && <label className="ql-cb"><input type="checkbox" checked={l.line.saveStd} onChange={(ev) => set((d) => setSaveStd(d, id, ev.target.checked))} /> 이 금액을 표준가로도 저장</label>}
        </>
      )}
    </div>
  );
}

function DiffFix({ l, adj, set, sc, lab }: { l: LineEval; adj: AdjKey; set: (f: (d: Draft) => Draft) => void; sc: Scenario; lab: Lab }) {
  const id = l.line.id;
  const kept = l.line.keepStd.includes(adj);
  const cur = l.line.manual[adj];
  const stdRec = l.std?.cond.recoveryWeeks ?? 0;
  const defaultSign = adj === "nonGlp" ? -1 : (l.line.cond.recoveryWeeks ?? 0) > stdRec ? 1 : -1;
  const [sign, setSign] = useState<1 | -1>(cur !== undefined && cur !== 0 ? (cur > 0 ? 1 : -1) : (defaultSign as 1 | -1));
  const memo = kept ? lab.state.draft.memo.find((m) => m.startsWith(`${l.line.name}:`)) : null;
  return (
    <div className="ql-fix">
      <div className="seg" role="group" aria-label="처리 방법">
        <button type="button" aria-pressed={!kept} onClick={() => kept && set((d) => setManual(d, id, adj, null))}>금액 넣기</button>
        <button type="button" aria-pressed={kept} onClick={() => set((d) => keepStandard(d, id, adj, lab.state.list))}>기관 기준대로 견적</button>
      </div>
      {kept ? (
        <p className="ql-muted">의뢰자에게 함께 가는 메모: {memo}</p>
      ) : (
        <div className="ql-field ql-field--row">
          <div className="seg" role="group" aria-label="더하기 또는 빼기">
            <button type="button" aria-pressed={sign === 1} onClick={() => { setSign(1); if (cur) set((d) => setManual(d, id, adj, Math.abs(cur))); }}>더하기</button>
            <button type="button" aria-pressed={sign === -1} onClick={() => { setSign(-1); if (cur) set((d) => setManual(d, id, adj, -Math.abs(cur))); }}>빼기</button>
          </div>
          <NumInput label={`${l.line.name} 조정 금액`} value={cur === undefined ? null : Math.abs(cur)} onChange={(v) => set((d) => setManual(d, id, adj, v === null ? null : sign * v))} />
        </div>
      )}
    </div>
  );
}

function BlankFix({ l, k, set, id }: { l: LineEval; k: CondKey; set: (f: (d: Draft) => Draft) => void; id: string }) {
  const v = l.line.cond[k];
  const done = l.line.confirmed.includes(k);
  if (k === "glp") {
    return (
      <div className="ql-fix">
        <div className="seg" role="group" aria-label="GLP 여부">
          {(["GLP", "Non-GLP"] as const).map((g) => (
            <button key={g} type="button" aria-pressed={done && v === g} onClick={() => set((d) => confirmBlank(d, id, "glp", g))}>{g}{!done && v === g ? " (기준)" : ""}</button>
          ))}
        </div>
      </div>
    );
  }
  if (k === "recoveryWeeks") {
    const opts = Array.from(new Set([0, 2, 4, typeof v === "number" ? v : 0])).sort((a, b) => a - b);
    return (
      <div className="ql-fix">
        <div className="ql-chips" role="group" aria-label="회복 기간">
          {opts.map((w) => (
            <button key={w} type="button" className="chip chip--sm" aria-pressed={done && v === w} onClick={() => set((d) => confirmBlank(d, id, "recoveryWeeks", w))}>{w === 0 ? "회복군 없음" : `${w}주`}{!done && v === w ? " (기준)" : ""}</button>
          ))}
        </div>
      </div>
    );
  }
  return (
    <div className="ql-fix">
      {done ? <p className="ql-muted">{withRo(condValue(k, v))} 확인했어요.</p> : <button type="button" className="b2 bsm" onClick={() => set((d) => confirmBlank(d, id, k, v as never))}>{withRo(condValue(k, v))} 확인</button>}
    </div>
  );
}

function LineTable({ e }: { e: Eval }) {
  return (
    <ol className="ql-tbl">
      {e.lines.map((l, i) => (
        <li key={l.line.id}>
          <div className="ql-tbl__r">
            <span className="ql-tbl__n">{i + 1}</span>
            <div className="ql-tbl__name"><b>{l.line.name}</b><span className="ql-muted">{condLine(shownCond(l)) || "조건 없음"}</span></div>
            <span className="ql-amt">{l.base !== null ? won(l.base) : <span className="cmp-gap">금액 없음</span>}{l.baseFrom === "entered" && <small className="ql-muted"> 넣은 금액</small>}</span>
          </div>
          {l.adjs.map((a) => (
            <div key={a.key} className="ql-tbl__r ql-tbl__adj">
              <span className="ql-tbl__n" />
              <span className="ql-tbl__name">{a.label}{!a.rule && <small className="ql-muted"> 넣은 금액</small>}</span>
              <span className="ql-amt">{a.amount !== null ? `${fmtSigned(a.amount)}원` : <span className="cmp-gap">금액 없음</span>}</span>
            </div>
          ))}
          {l.adjs.length > 0 && l.total !== null && (
            <div className="ql-tbl__r ql-tbl__sub"><span className="ql-tbl__n" /><span className="ql-tbl__name">줄 금액</span><span className="ql-amt">{won(l.total)}</span></div>
          )}
        </li>
      ))}
    </ol>
  );
}

function Steps({ e }: { e: Eval }) {
  const t = e.totals;
  return (
    <div className="ql-calc">
      {t.steps.map((s, i) => (
        <div key={s.key} className="ql-calc__r" data-zero={s.amount === 0 ? "1" : "0"}>
          <span className="ql-calc__n">{i + 1}</span>
          <span className="ql-calc__l"><b>{s.label}</b><small>{s.note}</small></span>
          <span className="ql-amt">{s.key === "base" ? won(s.amount) : `${fmtSigned(s.amount)}원`}</span>
        </div>
      ))}
      <div className="ql-calc__sum"><span>공급가액</span><b>{won(t.supply)}</b></div>
      <div className="ql-calc__sum"><span>VAT</span><b>{won(t.vat)}</b></div>
      <div className="ql-calc__sum ql-calc__grand"><span>합계</span><b>{won(t.grand)}</b></div>
    </div>
  );
}

/* ── 3. 미리보기와 보내기 ─────────────────────────────── */

export function SendView({ sid, sc, e, lab }: { sid: string; sc: Scenario; e: Eval; lab: Lab }) {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [asClient, setAsClient] = useState(false);
  const { state } = lab;
  const last = state.sent[state.sent.length - 1];
  const issued = [...ISSUED, ...state.sent.map((s) => s.no)];

  const send = (d: Draft) => {
    const no = quoteNo(TODAY, issued);
    lab.update((s) => {
      const { list, saved } = applySaves(s.list, d);
      return { ...s, draft: d, list, sent: [...s.sent, { no, draft: d, list: s.list, saved }], done: true };
    });
    setAsking(false);
  };
  const next = () => {
    lab.update((s) => ({ ...s, draft: buildDraft(sc.request, s.list), done: false }));
    setAsClient(false);
    router.push(labHref(sid, "check"));
  };

  if (state.done && last) {
    const se = evaluate(last.draft, last.list, sc.rules);
    return (
      <div className="ql-screen">
        <div className="note note--ok ql-sec" role="status">
          <div>
            <p>{sc.request.client}에 <b>{last.no}</b> 견적서를 보냈어요.</p>
            <p>{last.saved.length ? `기관 기준에 반영함: ${last.saved.join(", ")}` : "기관 기준은 바뀌지 않았어요. 넣은 금액은 이번 견적에만 쓰였어요."}</p>
          </div>
        </div>
        <div className="ql-acts ql-sec">
          <div className="seg" role="group" aria-label="보는 쪽">
            <button type="button" aria-pressed={!asClient} onClick={() => setAsClient(false)}>기관이 보낸 견적서</button>
            <button type="button" aria-pressed={asClient} onClick={() => setAsClient(true)}>의뢰자 화면으로 보기</button>
          </div>
          <button type="button" className="b2" onClick={next}>같은 요청으로 다음 견적 열기</button>
        </div>
        {asClient && <p className="ql-muted ql-gap">{sc.request.client}가 받은 화면이에요. 기관이 보낸 줄과 금액이 그대로 보여야 해요.</p>}
        <QuoteDoc e={se} d={last.draft} sc={sc} no={last.no} client={asClient} />
      </div>
    );
  }

  if (!e.ready) {
    return (
      <div className="ql-screen">
        <div className="empty">
          <b>미리보기가 잠겨 있어요</b>
          {e.blockers.map((b) => <span key={b} className="ql-block">{b}</span>)}
          <div className="ql-acts ql-acts--c"><Link className="b1" href={labHref(sid, "check")}>확인할 곳으로</Link></div>
        </div>
      </div>
    );
  }

  const ask = needsConfirm(e, state.draft);
  return (
    <div className="ql-screen">
      <header className="ph">
        <div>
          <h1>미리보기</h1>
          <p>의뢰자가 받는 견적서 모양 그대로예요. 보내면 견적 번호가 붙어요.</p>
        </div>
      </header>
      <QuoteDoc e={e} d={state.draft} sc={sc} no={null} client={false} />
      {asking && ask ? (
        <div className="card card--pad ql-sec ql-confirm" role="alertdialog" aria-label="보내기 전 확인">
          <p><b>{ask}</b></p>
          <p className="ql-muted">할인 {won(e.totals.discount)}, 시험 금액의 약 {e.totals.discountPct.toFixed(1)}%예요. 기관 한도는 {sc.rules.discountLimitPct}%예요.</p>
          <div className="ql-acts">
            <button type="button" className="b1" onClick={() => send(allowOverLimit(state.draft, true))}>그대로 보내기</button>
            <Link className="b2" href={labHref(sid, "check")}>할인 고치기</Link>
          </div>
        </div>
      ) : (
        <div className="ql-acts ql-sec">
          <button type="button" className="b1" onClick={() => (ask ? setAsking(true) : send(state.draft))}>{sc.request.client}에 보내기</button>
          <Link className="b2" href={labHref(sid, "check")}>고치기</Link>
        </div>
      )}
    </div>
  );
}

function QuoteDoc({ e, d, sc, no, client }: { e: Eval; d: Draft; sc: Scenario; no: string | null; client: boolean }) {
  const t = e.totals;
  const vatSep = sc.rules.vat.mode === "separate";
  return (
    <article className="ql-doc" data-client={client ? "1" : "0"} aria-label="견적서">
      <header className="ql-doc__h">
        <div>
          <span className="ql-muted">견적서</span>
          <h2>{no ?? "보내면 번호가 붙어요"}</h2>
        </div>
        <span className="ql-muted">{TODAY}</span>
      </header>
      <dl className="ql-doc__who">
        <div><dt>받는 곳</dt><dd>{sc.request.client}<small>{sc.request.product}</small></dd></div>
        <div><dt>보내는 곳</dt><dd>{SUPPLIER.name}<small>{SUPPLIER.person} · {SUPPLIER.email}</small></dd></div>
      </dl>
      <LineTable e={e} />
      <div className="ql-doc__sum">
        <div><span>시험 금액 합</span><b>{won(t.sum)}</b></div>
        {t.adjust !== 0 && <div><span>기관 조정</span><b>{fmtSigned(t.adjust)}원</b></div>}
        {t.discount !== 0 && <div><span>할인</span><b>{fmtSigned(-t.discount)}원</b></div>}
        {t.round !== 0 && <div><span>절사</span><b>{fmtSigned(t.round)}원</b></div>}
        <div><span>공급가액</span><b>{won(t.supply)}</b></div>
        <div><span>{vatSep ? `VAT ${sc.rules.vat.pct}%` : `VAT ${sc.rules.vat.pct}% (포함)`}</span><b>{won(t.vat)}</b></div>
        <div className="ql-doc__grand"><span>합계{vatSep ? " (VAT 포함)" : ""}</span><b>{won(t.grand)}</b></div>
      </div>
      {d.memo.length > 0 && (
        <div className="ql-doc__memo">
          <b>참고</b>
          {d.memo.map((m) => <p key={m}>{m}</p>)}
        </div>
      )}
    </article>
  );
}
