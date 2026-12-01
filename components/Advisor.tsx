"use client";
import { Cite } from "@/components/Cite";
import { useEffect, useMemo, useRef, useState } from "react";
import { Caret } from "@/components/app/ui";
import { ADVISOR_DISCLAIMER, advise, toRequestValues, visibleQuestions, type Answers, type Question } from "@/lib/advisor";
import type { Values } from "@/lib/rfq-schema";
import "./advisor.css";

const STEP_TITLES = ["무엇을, 어느 단계에", "임상 계획", "이미 가진 자료"];

const answered = (a: Answers, q: Question) => {
  const v = a[q.id];
  return Array.isArray(v) ? v.length > 0 : !!v;
};

/**
 * 상황을 묻고 시험 구성을 제안한다.
 * 한 질문씩 답변 → 제안 화면. 이전 답변은 접어두고 수정할 수 있다.
 */
export function Advisor({ onApply, onManual }: { onApply: (v: Values) => void; onManual: () => void }) {
  const [a, setA] = useState<Answers>({});
  const [step, setStep] = useState(1);
  const [activeId, setActiveId] = useState("product");
  const [done, setDone] = useState<string[]>([]);
  const heading = useRef<HTMLHeadingElement>(null);
  const mounted = useRef(false);
  const [off, setOff] = useState<Set<string>>(new Set());
  const [on, setOn] = useState<Set<string>>(new Set());

  const qs = visibleQuestions(a).sort((x, y) => x.step - y.step);
  useEffect(() => {
    if (!mounted.current) { mounted.current = true; return; }
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  }, [activeId, step]);
  const advice = useMemo(() => (step === 4 ? advise(a) : null), [step, a]);

  const ordered = (answers: Answers) => visibleQuestions(answers).sort((x, y) => x.step - y.step);
  const clean = (answers: Answers) => {
    const next = { ...answers };
    // Remove answers whose conditions no longer apply, including dependent branches.
    let removed = true;
    while (removed) {
      removed = false;
      const visible = new Set(ordered(next).map((q) => q.id));
      for (const id of Object.keys(next)) if (!visible.has(id)) { delete next[id]; removed = true; }
    }
    return next;
  };
  const advance = (answers: Answers, id: string) => {
    const visible = ordered(answers);
    const completed = [...new Set([...done, id])].filter((key) => visible.some((q) => q.id === key));
    setDone(completed);
    const next = visible.find((q) => !completed.includes(q.id));
    if (next) { setActiveId(next.id); setStep(1); }
    else setStep(4);
  };
  const pick = (q: Question, o: string) => {
    const cur = Array.isArray(a[q.id]) ? (a[q.id] as string[]) : [];
    const value = !q.multi ? o : o === "없음" ? (cur.includes(o) ? [] : [o]) : cur.includes(o) ? cur.filter((x) => x !== o) : [...cur.filter((x) => x !== "없음"), o];
    const next = clean({ ...a, [q.id]: value });
    setA(next);
    setOff(new Set()); setOn(new Set());
    if (!q.multi) advance(next, q.id);
  };
  const edit = (id: string) => { setActiveId(id); setStep(1); };
  const move = (_n: number) => edit(qs[0].id);

  /* ── 제안 화면 ── */
  if (step === 4 && advice) {
    if (!advice.supported) {
      return (
        <div style={{ maxWidth: 640, margin: "0 auto" }}>
          <button type="button" className="crumb" style={{ background: "none", border: 0, padding: 0 }} onClick={() => move(1)}><Caret size={14} /> 이전</button>
          <div className="ph"><div><h1>이 유형은 준비 중이에요</h1><p>{advice.message}</p></div></div>
          <div className="cta"><button type="button" className="b1 blg bfull" onClick={onManual}>직접 고르기</button></div>
        </div>
      );
    }
    const isOn = (k: string, def: boolean) => (def ? !off.has(k) : on.has(k));
    const toggle = (k: string, def: boolean) => {
      const s = new Set(def ? off : on);
      if (s.has(k)) s.delete(k); else s.add(k);
      if (def) setOff(s); else setOn(s);
    };
    const selected = new Set(advice.tests.filter((t) => isOn(t.key, t.on)).map((t) => t.key));
    const cats = [...new Set(advice.tests.map((t) => t.category))];
    const sec = (title: string, sub?: string) => (
      <div>
        <h2 style={{ fontSize: 16, fontWeight: 700 }}>{title}</h2>
        {sub && <p className="dcard__desc">{sub}</p>}
      </div>
    );
    return (
      <div className="advisor" style={{ maxWidth: 720, margin: "0 auto" }}>
        <div className="ph">
          <div>
            <h1 ref={heading} tabIndex={-1} style={{ textWrap: "balance", scrollMarginTop: 24 }}>가이드라인 기준 시험</h1>
          </div>
        </div>

        <div className="stack" style={{ gap: 14 }}>
          {/* 시안 r-advisor2: 해당 · 시험 · 근거 표. 해당을 풀면 요청서에서 빠진다 */}
          <div className="adv-tw">
            <table className="adv-tbl">
              <thead><tr><th scope="col"><span className="sr-only">해당 여부</span></th><th scope="col">시험</th><th scope="col">근거</th></tr></thead>
              {cats.map((c) => (
                <tbody key={c}>
                  <tr className="adv-tbl__cat"><th scope="rowgroup" colSpan={3}>{c}</th></tr>
                  {advice.tests.filter((t) => t.category === c).map((t) => {
                    const checked = isOn(t.key, t.on);
                    return (
                      <tr key={t.key} data-on={checked ? "1" : "0"}>
                        <td className="adv-tbl__pick">
                          <label htmlFor={`adv-${t.key}`}>
                            <input id={`adv-${t.key}`} type="checkbox" checked={checked} onChange={() => toggle(t.key, t.on)} aria-label={`${t.label} 해당`} />
                            <span aria-hidden="true">해당</span>
                          </label>
                        </td>
                        <td><b>{t.label}</b><small>{t.reason}</small></td>
                        <td className="adv-tbl__cite"><Cite basis={t.basis} /></td>
                      </tr>
                    );
                  })}
                </tbody>
              ))}
            </table>
          </div>
          <div><button type="button" className="b2 bsm" onClick={() => move(3)}>답변 고치기</button></div>

          {advice.owned.length > 0 && (
            <section className="dcard">
              {sec("이미 가진 시험", "목록에서 뺐어요. 제출용으로 쓸 수 있는지는 GLP 여부와 시험 조건에 달려 있어요.")}
              <div className="chips">{advice.owned.map((o) => <span key={o} className="tag">{o}</span>)}</div>
            </section>
          )}

          {advice.notes.length > 0 && (
            <section className="dcard">
              {sec(`확인할 점 ${advice.notes.length}`)}
              {[...new Set(advice.notes.map((n) => n.topic ?? "기타"))].map((topic, i) => {
                const list = advice.notes.filter((n) => (n.topic ?? "기타") === topic);
                return (
                  <details key={topic} open={i === 0} style={{ borderTop: i ? "1px solid var(--track)" : undefined, paddingTop: i ? 10 : 0 }}>
                    <summary style={{ cursor: "pointer", fontSize: 14, fontWeight: 600, color: "var(--ink)" }}>{topic} <span style={{ fontWeight: 400, color: "var(--muted)" }}>{list.length}</span></summary>
                    <ul style={{ margin: "8px 0 0", paddingLeft: 18, display: "flex", flexDirection: "column", gap: 8, fontSize: 14, color: "var(--body)", lineHeight: 1.55 }}>
                      {list.map((n) => (
                        <li key={n.text}>{n.text}<Cite basis={n.basis} /></li>
                      ))}
                    </ul>
                  </details>
                );
              })}
            </section>
          )}

          {advice.prereq.length > 0 && (
            <section className="dcard">
              {sec("일정상 먼저 끝나야 하는 것")}
              <ul style={{ margin: 0, paddingLeft: 18, display: "flex", flexDirection: "column", gap: 4, fontSize: 14, color: "var(--body)" }}>
                {advice.prereq.map((x) => <li key={x}>{x}</li>)}
              </ul>
            </section>
          )}

          {advice.askCro.length > 0 && (
            <section className="dcard">
              {sec("기관마다 다른 부분", "가이드라인이 정하지 않아 기관마다 방식이 달라요. 비교표에 기관별 설명을 나란히 보여요.")}
              <ul style={{ margin: 0, paddingLeft: 18, display: "flex", flexDirection: "column", gap: 4, fontSize: 14, color: "var(--body)" }}>
                {advice.askCro.map((x) => <li key={x}>{x}</li>)}
              </ul>
            </section>
          )}

          {advice.later.length > 0 && (
            <section className="dcard">
              {sec("나중 단계에 필요한 시험", "지금 요청서에는 넣지 않았어요.")}
              <ul style={{ margin: 0, paddingLeft: 18, display: "flex", flexDirection: "column", gap: 8, fontSize: 14, color: "var(--body)" }}>
                {advice.later.map((l) => (
                  <li key={l.label}><b style={{ color: "var(--ink)", fontWeight: 600 }}>{l.label}</b>: {l.when}<Cite basis={l.basis} /></li>
                ))}
              </ul>
            </section>
          )}

          <p className="note note--tint" role="note">{ADVISOR_DISCLAIMER}</p>

          <div className="adv-bar">
            <span className="adv-bar__n tnum">해당 시험 {selected.size}개</span>
            <button type="button" className="b1" disabled={selected.size === 0} onClick={() => onApply(toRequestValues(a, advice, selected))}>
              이 구성으로 계속
            </button>
          </div>
        </div>
      </div>
    );
  }

  /* One current question; completed answers remain compact and editable. */
  const current = qs.find((q) => q.id === activeId) ?? qs.find((q) => !done.includes(q.id)) ?? qs[0];
  const index = qs.findIndex((q) => q.id === current.id);
  const previous = qs.filter((q) => done.includes(q.id) && q.id !== current.id);
  const value = a[current.id];
  const selected = (o: string) => Array.isArray(value) ? value.includes(o) : value === o;
  const answerOf = (q: Question) => (Array.isArray(a[q.id]) ? (a[q.id] as string[]).join(" · ") : (a[q.id] as string | undefined)) || "건너뜀";
  // 시안 r-advisor: 위에 질문 3단계, 가운데 대화 줄(지난 질문과 답 · 지금 질문과 선택지), 아래 직접 고르기 · 다음
  return <div className="advisor" style={{ maxWidth: 720, margin: "0 auto" }}>
    <h1 className="sr-only">필요한 시험 찾아보기</h1>
    <ol className="adv-steps" aria-label="질문 단계">
      {STEP_TITLES.map((t, i) => (
        <li key={t} aria-current={current.step === i + 1 ? "step" : undefined} data-done={current.step > i + 1 ? "1" : "0"}><span className="tnum" aria-hidden="true">{i + 1}</span>{t}</li>
      ))}
    </ol>
    <div className="adv-th">
      <p className="adv-ai adv-ai--note">개발 상황을 고르면 해당하는 가이드라인 기준을 보여 줘요.</p>
      {previous.map((q) => (
        <div key={q.id} className="adv-qa">
          <p className="adv-ai">{q.q}</p>
          <button type="button" className="cr-me adv-me" onClick={() => edit(q.id)} aria-label={`${q.q} 답 고치기: ${answerOf(q)}`}>{answerOf(q)}</button>
        </div>
      ))}
      <section key={current.id} className="adv-cur" role="group" aria-labelledby="advisor-question">
        <h2 id="advisor-question" ref={heading} tabIndex={-1} className="adv-ai adv-ai--q">{current.q}</h2>
        {current.sub && <p className="adv-sub">{current.sub}</p>}
        <div className="chips">{current.options.map((o) => <button key={o} type="button" className="chip" aria-pressed={selected(o)} onClick={() => pick(current, o)}>{o}</button>)}</div>
      </section>
    </div>
    <div className="adv-bar">
      <button type="button" className="b2" onClick={onManual}>직접 고르기</button>
      <span className="adv-bar__sp" />
      {index > 0 && <button type="button" className="btxt" onClick={() => edit(qs[index - 1].id)}><Caret size={14} /> 이전 질문</button>}
      {!current.required && <button className="b2" type="button" onClick={() => { const next = clean({ ...a, [current.id]: undefined }); setA(next); setOff(new Set()); setOn(new Set()); advance(next, current.id); }}>건너뛰기</button>}
      <button className="b1" type="button" disabled={!answered(a, current)} onClick={() => advance(a, current.id)}>다음</button>
    </div>
  </div>;
}
