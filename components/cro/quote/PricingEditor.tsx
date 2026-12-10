"use client";

import { useEffect, useMemo, useState } from "react";
import { comma } from "@/lib/format";
import { Caret } from "@/components/app/ui";
import { QUOTE_CLASS_LABEL, type QuoteClass } from "@/lib/quote-calc";
import { QUOTE_CLASSES } from "@/lib/quote-studies";
import {
  COST_PARTS,
  NONGLP_METHODS,
  PRICE_EXAMPLES,
  ROUND_UNITS,
  rulePreview,
  ruleChecks,
  type CostPart,
  type PriceRow,
  type RuleForm,
} from "@/lib/quote-pricing";

type Props = {
  initialTable: PriceRow[];
  initialRule: RuleForm;
  /** 표준 시험들의 가격 구성 항목 (항목 차감 방식에서 고를 목록) */
  partOptions: { key: string; label: string }[];
  /** 예시 화면용: 저장 요청을 보내지 않는다 */
  preview?: boolean;
};

let seq = 0;
const newId = () => `new-${Date.now().toString(36)}-${++seq}`;
const CARD = { display: "flex", flexDirection: "column", gap: 16 } as const;

/**
 * 단가표와 계산 규칙 편집 (명세서 v0.2 §4-3, §4-4).
 * 단가표는 분류별로 나눠 보이고, 계산 규칙은 기관에 하나다. 아래 미리보기가 규칙을 바꿀 때마다 다시 계산된다.
 */
export function PricingEditor({ initialTable, initialRule, partOptions, preview = false }: Props) {
  const [table, setTable] = useState<PriceRow[]>(initialTable);
  const [rule, setRule] = useState<RuleForm>(initialRule);
  const [cls, setCls] = useState<QuoteClass>("tox");
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string[] } | null>(null);

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const rows = table.filter((r) => r.quote_class === cls);
  const counts = useMemo(() => {
    const m = new Map<QuoteClass, number>();
    for (const r of table) m.set(r.quote_class, (m.get(r.quote_class) ?? 0) + 1);
    return m;
  }, [table]);
  const labels = useMemo(() => Object.fromEntries(partOptions.map((p) => [p.key, p.label])), [partOptions]);
  const pv = useMemo(() => rulePreview(rule, table, labels), [rule, table, labels]);
  const checks = ruleChecks(rule);

  const edit = (id: string, p: Partial<PriceRow>) => { setTable((t) => t.map((r) => (r.id === id ? { ...r, ...p } : r))); setDirty(true); };
  const add = (p: Partial<PriceRow> = {}) => { setTable((t) => [...t, { id: newId(), quote_class: cls, key: "", label: "", unit: "", amount: null, cost_part: null, note: null, ...p }]); setDirty(true); };
  const remove = (id: string) => { setTable((t) => t.filter((r) => r.id !== id)); setDirty(true); };
  const fill = () => { for (const x of PRICE_EXAMPLES[cls]) add({ label: x.label, unit: x.unit, cost_part: x.cost_part ?? null }); };
  const set = (p: Partial<RuleForm>) => { setRule((r) => ({ ...r, ...p })); setDirty(true); };

  const save = async () => {
    setMsg(null);
    if (preview) { setMsg({ ok: true, text: ["예시 화면이라 저장하지 않았습니다."] }); return; }
    setBusy(true);
    try {
      const res = await fetch("/api/cro/quote/pricing", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ table, rule }) });
      const d = (await res.json().catch(() => ({}))) as { error?: string; errors?: string[]; table?: PriceRow[]; rule?: RuleForm };
      if (!res.ok) { setMsg({ ok: false, text: d.errors?.length ? d.errors : [d.error || "저장하지 못했습니다."] }); return; }
      if (d.table) setTable(d.table);
      if (d.rule) setRule(d.rule);
      setDirty(false);
      setMsg({ ok: true, text: ["저장했습니다."] });
    } catch {
      setMsg({ ok: false, text: ["저장하지 못했습니다. 연결을 확인해 주세요."] });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="stack">
      <section className="card card--pad stack" style={CARD} aria-labelledby="pt-title">
        <div>
          <h2 id="pt-title" style={{ fontSize: 17, margin: 0 }}>단가표</h2>
          <p style={{ fontSize: 13.5, color: "var(--muted)", margin: "4px 0 0" }}>표준 설계에서 군·동물·검체를 늘리거나 줄일 때 쓰는 단위 금액입니다. 견적서를 쓸 때 수량만 적으면 이 금액으로 계산합니다.</p>
        </div>
        <div className="chips" role="group" aria-label="분류">
          {QUOTE_CLASSES.map((c) => (
            <button key={c} type="button" className="chip chip--sm" aria-pressed={cls === c} onClick={() => setCls(c)}>
              {QUOTE_CLASS_LABEL[c]} {counts.get(c) ?? 0}
            </button>
          ))}
        </div>

        {rows.length === 0 ? (
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            <span style={{ fontSize: 14, color: "var(--muted)" }}>{QUOTE_CLASS_LABEL[cls]} 단가가 아직 없습니다.</span>
            <button type="button" className="b2 bsm" onClick={fill}>설계 예로 채우기</button>
            <button type="button" className="b2 bsm" onClick={() => add()}>직접 추가</button>
          </div>
        ) : (
          <div className="stack" style={{ gap: 10 }}>
            {rows.map((r) => (
              <div key={r.id} className="pr-row">
                <input className="inp" aria-label="항목 이름" placeholder="항목 이름" value={r.label} onChange={(e) => edit(r.id, { label: e.target.value.slice(0, 80) })} />
                <input className="inp" aria-label={`${r.label || "항목"} 단위`} placeholder="단위" value={r.unit} onChange={(e) => edit(r.id, { unit: e.target.value.slice(0, 20) })} />
                <div className="numin">
                  <input aria-label={`${r.label || "항목"} 금액`} type="text" inputMode="numeric" placeholder="0" value={r.amount != null ? r.amount.toLocaleString("ko-KR") : ""} onChange={(e) => { const v = e.target.value.replace(/[^\d]/g, "").slice(0, 13); edit(r.id, { amount: v ? Number(v) : null }); }} />
                  <span>원</span>
                </div>
                {cls === "pd" && (
                  <div className="selwrap"><select className="sel" aria-label={`${r.label || "항목"} 비용 구분`} value={r.cost_part ?? ""} onChange={(e) => edit(r.id, { cost_part: (e.target.value || null) as CostPart | null })}>
                    <option value="">비용 구분</option>
                    {COST_PARTS.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
                  </select><Caret dir="down" color="var(--muted)" /></div>
                )}
                <button type="button" className="btxt" aria-label={`${r.label || "항목"} 빼기`} onClick={() => remove(r.id)}>빼기</button>
              </div>
            ))}
            <div><button type="button" className="btxt" onClick={() => add()}>줄 추가</button></div>
          </div>
        )}
      </section>

      <section className="card card--pad stack" style={CARD} aria-labelledby="rule-title">
        <div>
          <h2 id="rule-title" style={{ fontSize: 17, margin: 0 }}>계산 규칙</h2>
          <p style={{ fontSize: 13.5, color: "var(--muted)", margin: "4px 0 0" }}>이 기관의 모든 견적서에 같이 쓰입니다. 계산 순서는 표준 가격, 설계 변경, 비GLP 전환, 조정률, 할인, 절사 순으로 고정입니다.</p>
        </div>

        <div className="fld">
          <span className="fld__lab">비GLP 요청일 때</span>
          <div className="seg" role="group" aria-label="비GLP 계산 방식">
            {NONGLP_METHODS.map((m) => (
              <button key={m.value} type="button" aria-pressed={rule.nonglp_method === m.value} onClick={() => set({ nonglp_method: m.value })}>{m.label}</button>
            ))}
          </div>
          <p style={{ fontSize: 13, color: "var(--muted)", margin: "6px 0 0" }}>{NONGLP_METHODS.find((m) => m.value === rule.nonglp_method)?.help}</p>
          {rule.nonglp_method === "rate" && (
            <div style={{ maxWidth: 200, marginTop: 8 }}><Pct id="r-ng" label="차감 비율" value={rule.nonglp_rate} max={99.99} onChange={(v) => set({ nonglp_rate: v ?? 0 })} /></div>
          )}
          {rule.nonglp_method === "items" && (
            partOptions.length ? (
              <div className="chips" style={{ marginTop: 8 }} role="group" aria-label="뺄 항목">
                {partOptions.map((p) => {
                  const on = rule.nonglp_deduct_keys.includes(p.key);
                  return <button key={p.key} type="button" className="chip chip--sm" aria-pressed={on} onClick={() => set({ nonglp_deduct_keys: on ? rule.nonglp_deduct_keys.filter((k) => k !== p.key) : [...rule.nonglp_deduct_keys, p.key] })}>{p.label}</button>;
                })}
              </div>
            ) : (
              <p className="note note--tint" style={{ marginTop: 8 }}>표준 시험 화면에서 가격 구성을 먼저 적어 두면 여기서 뺄 항목을 고를 수 있습니다.</p>
            )
          )}
        </div>

        <div className="fld">
          <span className="fld__lab">분류별 조정률 <span style={{ fontWeight: 400, color: "var(--muted)" }}>표준 가격에 일괄로 더하거나 뺄 때만. 빼려면 앞에 - 를 붙입니다</span></span>
          <div className="pr-grid">
            {QUOTE_CLASSES.map((c) => (
              <Pct key={c} id={`r-adj-${c}`} label={QUOTE_CLASS_LABEL[c]} value={rule.adjust[c] ?? 0} min={-99.99} max={100} onChange={(v) => { const a = { ...rule.adjust }; if (v) a[c] = v; else delete a[c]; set({ adjust: a }); }} />
            ))}
          </div>
        </div>

        <div className="pr-grid">
          <Pct id="r-disc" label="할인 한도" value={rule.discount_limit} max={100} onChange={(v) => set({ discount_limit: v ?? 0 })} />
          <Pct id="r-vat" label="VAT" value={rule.vat_rate} max={99.99} onChange={(v) => set({ vat_rate: v ?? 0 })} />
        </div>

        <div className="pr-grid">
          <div className="fld">
            <label className="fld__lab" htmlFor="r-ru">절사 단위</label>
            <div className="selwrap"><select className="sel" id="r-ru" value={rule.round_unit} onChange={(e) => set({ round_unit: Number(e.target.value) })}>
              {ROUND_UNITS.map((u) => <option key={u.value} value={u.value}>{u.label}</option>)}
            </select><Caret dir="down" color="var(--muted)" /></div>
          </div>
          {rule.round_unit > 1 && (
            <>
              <div className="fld">
                <label className="fld__lab" htmlFor="r-rm">절사 방법</label>
                <div className="selwrap"><select className="sel" id="r-rm" value={rule.round_mode} onChange={(e) => set({ round_mode: e.target.value as RuleForm["round_mode"] })}>
                  <option value="floor">버림</option>
                  <option value="round">반올림</option>
                  <option value="ceil">올림</option>
                </select><Caret dir="down" color="var(--muted)" /></div>
              </div>
              <div className="fld">
                <label className="fld__lab" htmlFor="r-ra">절사 위치</label>
                <div className="selwrap"><select className="sel" id="r-ra" value={rule.round_at} onChange={(e) => set({ round_at: e.target.value as RuleForm["round_at"] })}>
                  <option value="total">합계에서 한 번</option>
                  <option value="line">시험마다</option>
                </select><Caret dir="down" color="var(--muted)" /></div>
              </div>
            </>
          )}
        </div>

        <div className="pr-grid">
          <div className="fld">
            <label className="fld__lab" htmlFor="r-pay">결제 조건 <span style={{ fontWeight: 400, color: "var(--muted)" }}>비워 두면 견적서마다 적습니다</span></label>
            <input className="inp" id="r-pay" value={rule.pay_terms ?? ""} placeholder="예: 착수금 30%, 중도금 40%, 잔금 30%" maxLength={200} onChange={(e) => set({ pay_terms: e.target.value || null })} />
          </div>
          <div className="fld">
            <label className="fld__lab" htmlFor="r-valid">유효기간 <span style={{ fontWeight: 400, color: "var(--muted)" }}>발행일부터</span></label>
            <div className="numin">
              <input id="r-valid" type="text" inputMode="numeric" placeholder="비워 두면 견적서마다" value={rule.valid_days ?? ""} onChange={(e) => { const v = e.target.value.replace(/[^\d]/g, "").slice(0, 4); set({ valid_days: v && Number(v) > 0 ? Number(v) : null }); }} />
              <span>일</span>
            </div>
          </div>
        </div>

        {checks.length > 0 && (
          <div className="note note--warn" role="status" style={{ flexDirection: "column", gap: 4 }}>
            {checks.map((c) => <div key={c}>{c}</div>)}
          </div>
        )}
      </section>

      <section className="card card--pad stack" style={CARD} aria-labelledby="pv-title">
        <div>
          <h2 id="pv-title" style={{ fontSize: 17, margin: 0 }}>이 규칙으로 계산하면</h2>
          <p style={{ fontSize: 13.5, color: "var(--muted)", margin: "4px 0 0" }}>GLP 표준 가격 1억 원인 독성 시험을 비GLP로 요청받은 예시입니다. 위 규칙을 바꾸면 바로 다시 계산됩니다.</p>
        </div>
        <div className="tbl-wrap"><table className="tbl">
          <thead><tr><th scope="col">단계</th><th scope="col" style={{ textAlign: "right" }}>변동</th><th scope="col" style={{ textAlign: "right" }}>금액</th></tr></thead>
          <tbody>
            {pv.steps.map((s, i) => (
              <tr key={i}>
                <td>{s.label}</td>
                <td style={{ textAlign: "right", color: "var(--muted)" }}>{i === 0 ? "" : `${s.delta > 0 ? "+" : ""}${s.delta.toLocaleString("ko-KR")}`}</td>
                <td style={{ textAlign: "right" }}>{comma(s.after)}</td>
              </tr>
            ))}
            <tr><td>VAT</td><td /><td style={{ textAlign: "right" }}>{comma(pv.vat)}</td></tr>
            <tr style={{ fontWeight: 600 }}><td>합계 (VAT 포함)</td><td /><td style={{ textAlign: "right" }}>{comma(pv.total + pv.vat)}</td></tr>
          </tbody>
        </table></div>
        {pv.checks.length > 0 && (
          <div className="note note--tint" style={{ flexDirection: "column", gap: 4 }}>{pv.checks.map((c) => <div key={c}>{c}</div>)}</div>
        )}
      </section>

      <div className="pr-save">
        <button type="button" className="b1" disabled={busy || !dirty} onClick={save}>{busy ? "저장 중" : "단가표·계산 규칙 저장"}</button>
        {dirty && !msg && <span style={{ fontSize: 13, color: "var(--warn-fg)" }}>저장하지 않은 변경이 있습니다</span>}
        {msg && (
          <div className={msg.ok ? "note note--ok" : "note note--warn"} role="status" style={{ margin: 0, flexDirection: "column", gap: 2 }}>
            {msg.text.map((t) => <div key={t}>{t}</div>)}
          </div>
        )}
      </div>
    </div>
  );
}

/** 0~1 비율을 % 로 입력받는다. 입력 중인 글자는 따로 들고 있다가 숫자로 바꿀 수 있을 때만 올린다 */
function Pct({ id, label, value, onChange, min = 0, max = 100 }: { id: string; label: string; value: number; onChange: (v: number | null) => void; min?: number; max?: number }) {
  const shown = (v: number) => (v ? String(Math.round(v * 10000) / 100) : "");
  const [txt, setTxt] = useState(shown(value));
  useEffect(() => { setTxt((t) => (Number(t) / 100 === value ? t : shown(value))); }, [value]);
  return (
    <div className="fld">
      <label className="fld__lab" htmlFor={id}>{label}</label>
      <div className="numin">
        <input
          id={id}
          type="text"
          inputMode="decimal"
          placeholder="0"
          value={txt}
          onChange={(e) => {
            const t = e.target.value.replace(/[^\d.-]/g, "").slice(0, 7);
            setTxt(t);
            const n = Number(t);
            if (t === "" || t === "-") onChange(null);
            else if (Number.isFinite(n) && n >= min && n <= max) onChange(Math.round(n * 100) / 10000);
          }}
        />
        <span>%</span>
      </div>
    </div>
  );
}
