"use client";

import Link from "next/link";
import { Plus, X } from "@phosphor-icons/react";
import {
  EMPTY_RULES, NON_GLP_METHODS, ROUND_UNITS, RULE_KIND_NAME, RULE_EXAMPLE, ruleExample,
  type NonGlpMethod, type QuoteRules, type RoundUnit, type RuleKind,
} from "@/lib/quote-rules";

const n = (v: number) => v.toLocaleString("ko-KR");
const signed = (v: number) => (v < 0 ? `- ${n(-v)}` : `+ ${n(v)}`);
const digits = (v: string) => v.replace(/[^\d]/g, "");
/** -50 ~ 100 사이 정수. 앞의 - 는 남긴다 */
const pct = (v: string, min: number, max: number): number => {
  const neg = v.trim().startsWith("-");
  const d = Number(digits(v) || 0);
  return Math.min(max, Math.max(min, neg ? -d : d));
};

/**
 * 견적서 계산 규칙 (0055). 견적서 양식 화면의 한 묶음.
 * 새 견적서가 사본으로 담는다. 바꿔도 이미 만든 견적서 금액은 그대로다
 */
export function RulesField({ value, onChange, disabled = false }: { value?: QuoteRules; onChange: (r: QuoteRules) => void; disabled?: boolean }) {
  const r = value ?? EMPTY_RULES;
  const set = (p: Partial<QuoteRules>) => onChange({ ...r, ...p });
  const setNg = (p: Partial<QuoteRules["nonGlp"]>) => set({ nonGlp: { ...r.nonGlp, ...p } });
  const setRound = (p: Partial<QuoteRules["round"]>) => set({ round: { ...r.round, ...p } });
  const method = NON_GLP_METHODS.find((m) => m.key === r.nonGlp.method) ?? NON_GLP_METHODS[0];
  const ex = ruleExample(r);

  return (
    <div className="qrl">
      <div className="fld">
        <span className="fld__lab" id="rl-ng">비GLP 전환</span>
        <div className="chips" role="radiogroup" aria-labelledby="rl-ng">
          {NON_GLP_METHODS.map((m) => (
            <button key={m.key} type="button" role="radio" className="chip" aria-checked={r.nonGlp.method === m.key} disabled={disabled} onClick={() => setNg({ method: m.key as NonGlpMethod })}>{m.name}</button>
          ))}
        </div>
        <p className="fld__help">GLP가 표준인 시험을 견적서에서 Non-GLP로 바꿀 때 쓰는 방식이에요. {method.help}{method.key !== "none" && " 의뢰자 견적서에는 \"비GLP 전환\" 줄로 보여요."}</p>
        {r.nonGlp.method === "rate" && (
          <div className="numin qrl__pct">
            <input aria-label="비GLP 전환 차감률" type="text" inputMode="numeric" disabled={disabled} value={r.nonGlp.pct || ""} placeholder="0" onChange={(e) => setNg({ pct: Math.min(90, Number(digits(e.target.value) || 0)) })} />
            <span>%</span>
          </div>
        )}
        {r.nonGlp.method === "items" && (
          <div className="qrl__items">
            {r.nonGlp.items.map((it) => (
              <div key={it.id} className="qrl__item">
                <input aria-label="뺄 항목 이름" className="inp" disabled={disabled} value={it.label} maxLength={60} placeholder="예: QA 점검" onChange={(e) => setNg({ items: r.nonGlp.items.map((x) => (x.id === it.id ? { ...x, label: e.target.value } : x)) })} />
                <div className="numin">
                  <input aria-label="뺄 금액" type="text" inputMode="numeric" disabled={disabled} value={it.amount ? n(it.amount) : ""} placeholder="0" onChange={(e) => setNg({ items: r.nonGlp.items.map((x) => (x.id === it.id ? { ...x, amount: Number(digits(e.target.value) || 0) } : x)) })} />
                  <span>원</span>
                </div>
                {!disabled && <button type="button" className="qed__x" aria-label="항목 빼기" onClick={() => setNg({ items: r.nonGlp.items.filter((x) => x.id !== it.id) })}><X size={14} /></button>}
              </div>
            ))}
            {!disabled && r.nonGlp.items.length < 10 && (
              <button type="button" className="btxt" onClick={() => setNg({ items: [...r.nonGlp.items, { id: `n${Date.now().toString(36)}`, label: r.nonGlp.items.length ? "" : "QA 점검", amount: 0 }] })}>
                <Plus size={14} aria-hidden="true" /> 뺄 항목 추가
              </button>
            )}
          </div>
        )}
        {r.nonGlp.method === "price" && (
          <p className="fld__help">시험 목록에서 시험을 열고 <Link href="/cro/catalog">비GLP 표준가</Link> 칸에 금액을 적어요. 칸이 빈 시험은 금액을 그대로 둬요.</p>
        )}
      </div>

      <div className="fld">
        <span className="fld__lab">분류별 조정률</span>
        <div className="qrl__adj">
          {(Object.keys(RULE_KIND_NAME) as RuleKind[]).map((k) => (
            <label key={k} className="qrl__adjrow">
              <span>{RULE_KIND_NAME[k]}</span>
              <span className="numin">
                <input type="text" inputMode="numeric" disabled={disabled} value={r.adjust[k] ? String(r.adjust[k]) : ""} placeholder="0" onChange={(e) => set({ adjust: { ...r.adjust, [k]: pct(e.target.value, -50, 100) } })} />
                <span>%</span>
              </span>
            </label>
          ))}
        </div>
        <p className="fld__help">시험 금액을 이만큼 올리거나(+) 내려요(-). 의뢰자 견적서에는 줄 없이 금액에 포함돼 보여요. 효력시험은 단가표의 관리비·이익 %로 정해요.</p>
      </div>

      <div className="fld">
        <label className="fld__lab" htmlFor="rl-limit">할인 한도</label>
        <div className="numin qrl__pct">
          <input id="rl-limit" type="text" inputMode="numeric" disabled={disabled} value={r.discountLimit ?? ""} placeholder="없음" onChange={(e) => { const v = Number(digits(e.target.value)); set({ discountLimit: v ? Math.min(100, v) : null }); }} />
          <span>%</span>
        </div>
        <p className="fld__help">견적서 할인이 시험 금액 합계의 이 비율을 넘으면 편집 화면이 알려 주고 이유를 받아요. 저장을 막지는 않아요.</p>
      </div>

      <div className="fld">
        <span className="fld__lab" id="rl-round">단수 정리</span>
        <div className="chips" role="radiogroup" aria-labelledby="rl-round">
          {ROUND_UNITS.map((u) => (
            <button key={u.key} type="button" role="radio" className="chip" aria-checked={r.round.unit === u.key} disabled={disabled} onClick={() => setRound({ unit: u.key as RoundUnit })}>{u.name}</button>
          ))}
        </div>
        {r.round.unit !== 0 && (
          <div className="qrl__roundopts">
            <div className="chips" role="radiogroup" aria-label="정리 방식">
              <button type="button" role="radio" className="chip" aria-checked={r.round.mode === "floor"} disabled={disabled} onClick={() => setRound({ mode: "floor" })}>버림</button>
              <button type="button" role="radio" className="chip" aria-checked={r.round.mode === "round"} disabled={disabled} onClick={() => setRound({ mode: "round" })}>반올림</button>
            </div>
            <div className="chips" role="radiogroup" aria-label="정리할 곳">
              <button type="button" role="radio" className="chip" aria-checked={r.round.at === "test"} disabled={disabled} onClick={() => setRound({ at: "test" })}>시험마다</button>
              <button type="button" role="radio" className="chip" aria-checked={r.round.at === "total"} disabled={disabled} onClick={() => setRound({ at: "total" })}>공급가액에서</button>
            </div>
          </div>
        )}
        <p className="fld__help">
          {r.round.unit === 0
            ? "금액을 원 단위 그대로 둬요."
            : r.round.at === "test"
              ? "시험 금액마다 정리해요. 의뢰자 비교표의 시험별 금액과 견적서 금액이 그대로 맞아요."
              : "공급가액에서 한 번 정리하고 견적서에 단수 정리 줄로 보여요. 시험별 금액 합과 공급가액이 달라져요."}
        </p>
      </div>

      <div className="qrl__ex" aria-live="polite">
        <p className="qrl__exh">예시: 표준가 {n(RULE_EXAMPLE.std)}원인 독성시험을 Non-GLP로 바꾸면{r.nonGlp.method === "price" ? ` (비GLP 표준가 ${n(RULE_EXAMPLE.nonGlp)}원)` : ""}</p>
        <dl>
          {ex.steps.map((s, i) => (
            <div key={i}>
              <dt>{s.label}{s.note && <small>{s.note}</small>}</dt>
              <dd className="tnum">{i === 0 ? n(s.amount) : signed(s.amount)}</dd>
            </div>
          ))}
          <div className="qrl__exsum"><dt>공급가액 (할인 없이)</dt><dd className="tnum">{n(ex.supply)}원</dd></div>
        </dl>
        {r.discountLimit != null && <p className="qed__muted">할인은 {r.discountLimit}%, 이 예시라면 {n(Math.floor((ex.supply * r.discountLimit) / 100))}원까지 경고 없이 넣을 수 있어요.</p>}
      </div>
    </div>
  );
}
