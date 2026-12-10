"use client";

import { useEffect, useMemo, useState } from "react";
import { won } from "@/lib/format";
import {
  PART_EXAMPLES,
  QUOTE_CLASSES,
  QUOTE_CLASS_LABEL,
  classOf,
  defaultEndpoints,
  partsTotal,
  studyChecks,
  studyReady,
  type Endpoint,
  type StudyQuote,
} from "@/lib/quote-studies";
import type { PriceComponent, QuoteClass } from "@/lib/quote-calc";

type Props = {
  initial: StudyQuote[];
  /** 예시 화면용: 저장 요청을 보내지 않는다 */
  preview?: boolean;
  /** 예시 화면용: 처음부터 펼쳐 둘 시험 */
  openId?: string;
};

/**
 * 표준 시험 편집 (명세서 v0.2 §4-1).
 * 분류 칩으로 거르고, 시험마다 펼쳐서 표준 가격·가격 구성·평가항목·세부 설명을 정한다. 저장은 시험 한 건씩.
 */
export function StudyEditor({ initial, preview = false, openId }: Props) {
  const [studies, setStudies] = useState<StudyQuote[]>(initial);
  const [filter, setFilter] = useState<QuoteClass | "all">("all");
  const [dirty, setDirty] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (dirty.size === 0) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const counts = useMemo(() => {
    const m = new Map<QuoteClass, number>();
    for (const s of studies) m.set(classOf(s), (m.get(classOf(s)) ?? 0) + 1);
    return m;
  }, [studies]);
  const shown = studies.filter((s) => filter === "all" || classOf(s) === filter);

  const change = (id: string, p: Partial<StudyQuote>) => {
    setStudies((list) => list.map((s) => (s.id === id ? { ...s, ...p } : s)));
    setDirty((d) => new Set(d).add(id));
  };
  const saved = (s: StudyQuote) => {
    setStudies((list) => list.map((x) => (x.id === s.id ? s : x)));
    setDirty((d) => { const n = new Set(d); n.delete(s.id); return n; });
  };

  return (
    <div className="stack">
      <div className="chips" role="group" aria-label="분류">
        <button type="button" className="chip chip--sm" aria-pressed={filter === "all"} onClick={() => setFilter("all")}>전체 {studies.length}</button>
        {QUOTE_CLASSES.filter((c) => counts.get(c)).map((c) => (
          <button key={c} type="button" className="chip chip--sm" aria-pressed={filter === c} onClick={() => setFilter(c)}>
            {QUOTE_CLASS_LABEL[c]} {counts.get(c)}
          </button>
        ))}
      </div>
      {shown.map((s) => (
        <StudyCard key={s.id} study={s} dirty={dirty.has(s.id)} preview={preview} startOpen={s.id === openId} onChange={(p) => change(s.id, p)} onSaved={saved} />
      ))}
    </div>
  );
}

function StudyCard({ study: s, dirty, preview, startOpen, onChange, onSaved }: { study: StudyQuote; dirty: boolean; preview: boolean; startOpen: boolean; onChange: (p: Partial<StudyQuote>) => void; onSaved: (s: StudyQuote) => void }) {
  const [open, setOpen] = useState(startOpen);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const cls = classOf(s);
  const checks = studyChecks(s);
  const k = s.id;

  const save = async () => {
    setMsg(null);
    if (preview) { setMsg({ ok: true, text: "예시 화면이라 저장하지 않았습니다." }); return; }
    setBusy(true);
    try {
      const patch = { quote_class: s.quote_class, std_price: s.std_price, std_price_glp: s.std_price_glp, nonglp_price: s.nonglp_price, price_parts: s.price_parts, endpoints: s.endpoints, detail: s.detail };
      const res = await fetch("/api/cro/quote/studies", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: s.id, patch }) });
      const d = (await res.json().catch(() => ({}))) as { error?: string; study?: StudyQuote };
      if (!res.ok || !d.study) throw new Error(d.error || "저장하지 못했습니다.");
      onSaved(d.study);
      setMsg({ ok: true, text: "저장했습니다." });
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : "저장하지 못했습니다." });
    } finally {
      setBusy(false);
    }
  };

  const setPart = (i: number, p: Partial<PriceComponent>) => onChange({ price_parts: s.price_parts.map((x, j) => (j === i ? { ...x, ...p } : x)) });
  const setEndpoint = (i: number, p: Partial<Endpoint>) => onChange({ endpoints: s.endpoints.map((x, j) => (j === i ? { ...x, ...p } : x)) });
  const fillParts = () => onChange({ price_parts: PART_EXAMPLES[cls].map((x) => ({ ...x, amount: 0 })) });
  const total = partsTotal(s.price_parts);

  return (
    <div className="card" style={{ opacity: s.available ? 1 : 0.7 }}>
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} style={{ width: "100%", textAlign: "left", background: "none", border: 0, padding: "14px 16px", color: "var(--ink)" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <span style={{ fontSize: 15, fontWeight: 600 }}>{s.item}</span>
          <span className="pill pill--sf">{QUOTE_CLASS_LABEL[cls]}</span>
          {studyReady(s) ? <span className="pill pill--tint">{won(s.std_price ?? 0)}{s.std_price_glp ? "" : " · 비GLP"}</span> : <span className="pill pill--warn">표준 가격 없음</span>}
          {dirty && <span className="pill pill--warn">저장 안 됨</span>}
        </div>
        <div style={{ fontSize: 12.5, color: "var(--muted)", marginTop: 4 }}>
          {s.variant}{s.weeks ? ` · ${s.weeks}주` : ""}{!s.available ? " · 수행하지 않는 조합" : ""}
        </div>
      </button>

      {open && (
        <div style={{ padding: "0 16px 16px", display: "flex", flexDirection: "column", gap: 16, borderTop: "1px solid var(--track)" }}>
          {s.design && <p style={{ fontSize: 13, color: "var(--muted)", margin: "12px 0 0" }}>표준 설계: {s.design}</p>}

          <div className="fld">
            <span className="fld__lab">분류</span>
            <div className="chips">
              {QUOTE_CLASSES.map((c) => (
                <button key={c} type="button" className="chip chip--sm" aria-pressed={cls === c} onClick={() => onChange({ quote_class: c })}>{QUOTE_CLASS_LABEL[c]}</button>
              ))}
            </div>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 12 }}>
            <Money id={`${k}-std`} label="표준 가격 (VAT 별도)" value={s.std_price} onChange={(v) => onChange({ std_price: v })} />
            {s.std_price_glp && <Money id={`${k}-ng`} label="비GLP 가격 (따로 정할 때만)" value={s.nonglp_price} onChange={(v) => onChange({ nonglp_price: v })} />}
          </div>
          <label style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 14 }}>
            <button type="button" className="tgl" aria-pressed={s.std_price_glp} aria-label="표준 가격이 GLP 기준" onClick={() => onChange({ std_price_glp: !s.std_price_glp, nonglp_price: s.std_price_glp ? null : s.nonglp_price })}><span /></button>
            표준 가격이 GLP 기준
          </label>

          <div className="fld">
            <span className="fld__lab">가격 구성 <span style={{ fontWeight: 400, color: "var(--muted)" }}>항목 차감 방식으로 비GLP를 계산할 때 씁니다</span></span>
            {s.price_parts.length === 0 ? (
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button type="button" className="b2 bsm" onClick={fillParts}>설계 예로 채우기</button>
                <button type="button" className="b2 bsm" onClick={() => onChange({ price_parts: [{ key: "", label: "", amount: 0 }] })}>직접 추가</button>
              </div>
            ) : (
              <div className="stack" style={{ gap: 8 }}>
                {s.price_parts.map((p, i) => (
                  <div key={i} style={{ display: "flex", gap: 8, alignItems: "center" }}>
                    <input className="inp" aria-label="구성 이름" value={p.label} placeholder="이름" onChange={(e) => setPart(i, { label: e.target.value.slice(0, 60) })} style={{ flex: 1, minWidth: 0 }} />
                    <div className="numin" style={{ width: 170 }}>
                      <input aria-label={`${p.label || "구성"} 금액`} type="text" inputMode="numeric" value={p.amount ? p.amount.toLocaleString("ko-KR") : ""} placeholder="0" onChange={(e) => { const v = e.target.value.replace(/[^\d]/g, "").slice(0, 13); setPart(i, { amount: v ? Number(v) : 0 }); }} />
                      <span>원</span>
                    </div>
                    <button type="button" className="btxt" aria-label={`${p.label || "구성"} 빼기`} onClick={() => onChange({ price_parts: s.price_parts.filter((_, j) => j !== i) })}>빼기</button>
                  </div>
                ))}
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <button type="button" className="btxt" onClick={() => onChange({ price_parts: [...s.price_parts, { key: "", label: "", amount: 0 }] })}>줄 추가</button>
                  <span style={{ fontSize: 13, color: s.std_price != null && total !== s.std_price ? "var(--warn-fg)" : "var(--muted)" }}>합계 {won(total)}</span>
                </div>
              </div>
            )}
          </div>

          <div className="fld">
            <span className="fld__lab">기본 평가항목 <span style={{ fontWeight: 400, color: "var(--muted)" }}>견적서에 기본으로 들어가는 항목</span></span>
            {s.endpoints.length === 0 ? (
              <div><button type="button" className="b2 bsm" onClick={() => onChange({ endpoints: defaultEndpoints(cls) })}>설계 예로 채우기</button></div>
            ) : (
              <>
                <div className="chips">
                  {s.endpoints.map((e, i) => (
                    <button key={e.key} type="button" className="chip chip--sm" aria-pressed={e.on} onClick={() => setEndpoint(i, { on: !e.on })}>{e.label}</button>
                  ))}
                </div>
                <AddEndpoint onAdd={(label) => onChange({ endpoints: [...s.endpoints, { key: `e${Date.now().toString(36)}`, label, on: true }] })} />
              </>
            )}
          </div>

          <div className="fld">
            <label className="fld__lab" htmlFor={`${k}-detail`}>세부 설명 <span style={{ fontWeight: 400, color: "var(--muted)" }}>견적서의 시험 설명에 들어갑니다</span></label>
            <textarea className="ta" id={`${k}-detail`} rows={3} maxLength={2000} value={s.detail ?? ""} onChange={(e) => onChange({ detail: e.target.value || null })} />
          </div>

          {checks.length > 0 && (
            <div className="note note--warn" role="status">
              {checks.map((c) => <div key={c}>{c}</div>)}
            </div>
          )}

          <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
            <button type="button" className="b1" disabled={busy || !dirty} onClick={save}>{busy ? "저장 중" : "이 시험 저장"}</button>
            {msg && <span className={msg.ok ? "note note--ok" : "note note--warn"} role="status" style={{ margin: 0 }}>{msg.text}</span>}
          </div>
        </div>
      )}
    </div>
  );
}

function Money({ id, label, value, onChange }: { id: string; label: string; value: number | null; onChange: (v: number | null) => void }) {
  return (
    <div className="fld">
      <label className="fld__lab" htmlFor={id}>{label}</label>
      <div className="numin">
        <input id={id} type="text" inputMode="numeric" value={value != null ? value.toLocaleString("ko-KR") : ""} placeholder="0" onChange={(e) => { const v = e.target.value.replace(/[^\d]/g, "").slice(0, 13); onChange(v ? Number(v) : null); }} />
        <span>원</span>
      </div>
    </div>
  );
}

function AddEndpoint({ onAdd }: { onAdd: (label: string) => void }) {
  const [v, setV] = useState("");
  const add = () => { const t = v.trim().slice(0, 60); if (t) { onAdd(t); setV(""); } };
  return (
    <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
      <input className="inp" aria-label="평가항목 추가" value={v} placeholder="평가항목 추가" onChange={(e) => setV(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }} style={{ flex: 1, minWidth: 0 }} />
      <button type="button" className="b2 bsm" onClick={add} disabled={!v.trim()}>추가</button>
    </div>
  );
}
