"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { evaluate } from "@/lib/quote-lab/engine";
import { GROUPS, SCENARIOS, SITUATIONS, situationOf, type Level, type Screen, type Situation } from "@/lib/quote-lab/situations";
import { useLab, useMarks, type Mark } from "./store";
import { CheckView, InboxView, SendView } from "./Screens";
import { LAB, labHref } from "./paths";


/** 견적서 테스트 모드: 상황 목록, 또는 고른 상황의 화면 */
export function QuoteLab({ sid, view }: { sid: string | null; view: Screen | null }) {
  const { marks, setMark } = useMarks();
  const s = situationOf(sid);
  if (!sid) return <LabIndex marks={marks} />;
  if (!s || !s.open || !s.scenario) {
    return (
      <div className="ql">
        <div className="empty">
          <b>{s ? `${s.id}. ${s.title}` : "없는 상황이에요"}</b>
          {s ? "이 상황은 다음 차례에 열려요." : "상황 목록에서 골라 주세요."}
          <div className="ql-acts ql-acts--c"><Link className="b2" href={LAB}>상황 목록으로</Link></div>
        </div>
      </div>
    );
  }
  return <LabSituation key={s.id} s={s} view={view ?? s.screen ?? "check"} mark={marks[s.id]} setMark={(p) => setMark(s.id, p)} />;
}

function LabSituation({ s, view, mark, setMark }: { s: Situation; view: Screen; mark?: Mark; setMark: (p: Partial<Mark>) => void }) {
  const sc = SCENARIOS[s.scenario as string];
  const lab = useLab(s.id, sc);
  const e = useMemo(() => evaluate(lab.state.draft, lab.state.list, sc.rules), [lab.state.draft, lab.state.list, sc.rules]);
  const steps: { v: Screen; label: string }[] = [
    { v: "inbox", label: "1. 받은 요청" },
    { v: "check", label: e.checks.length ? `2. 확인할 곳 ${e.checks.length}곳` : "2. 확인할 곳" },
    { v: "send", label: e.ready || lab.state.done ? "3. 미리보기와 보내기" : "3. 미리보기 (잠김)" },
  ];
  return (
    <div className="ql">
      <SituationStrip s={s} rulesNote={sc.rulesNote} mark={mark} setMark={setMark} onReset={lab.reset} />
      <nav className="ql-steps" aria-label="견적서 단계">
        {steps.map((x) => (
          <Link key={x.v} href={labHref(s.id, x.v)} aria-current={x.v === view ? "page" : undefined} className="ql-steps__a">{x.label}</Link>
        ))}
      </nav>
      {view === "inbox" && <InboxView sid={s.id} sc={sc} e={e} />}
      {view === "check" && <CheckView sid={s.id} sc={sc} e={e} lab={lab} />}
      {view === "send" && <SendView sid={s.id} sc={sc} e={e} lab={lab} />}
    </div>
  );
}

function SituationStrip({ s, rulesNote, mark, setMark, onReset }: { s: Situation; rulesNote: string; mark?: Mark; setMark: (p: Partial<Mark>) => void; onReset: () => void }) {
  const [asked, setAsked] = useState(false);
  return (
    <section className="ql-sit" aria-label="지금 확인하는 상황">
      <div className="ql-sit__top">
        <span className="pill pill--ink">{s.id}</span>
        <b className="ql-sit__t">{s.title}</b>
        <span className="pill pill--sf">{s.level}</span>
        <Link className="btxt ql-sit__back" href={LAB}>상황 목록</Link>
      </div>
      <dl className="ql-sit__dl">
        <div><dt>해 볼 일</dt><dd>{s.try}</dd></div>
        <div><dt>이렇게 나와야 맞아요</dt><dd>{s.expect}</dd></div>
        <div><dt>이 기관 기준</dt><dd>{rulesNote}</dd></div>
      </dl>
      <div className="ql-sit__mark">
        <div className="seg" role="group" aria-label="확인 결과">
          <button type="button" aria-pressed={mark?.mark === "ok"} onClick={() => setMark({ mark: mark?.mark === "ok" ? null : "ok" })}>맞음</button>
          <button type="button" aria-pressed={mark?.mark === "bad"} onClick={() => setMark({ mark: mark?.mark === "bad" ? null : "bad" })}>이상함</button>
        </div>
        <input className="inp ql-sit__memo" aria-label="메모" placeholder="이상한 점이나 고칠 점 (이 기기에만 남아요)" value={mark?.memo ?? ""} onChange={(ev) => setMark({ memo: ev.target.value })} />
        {asked ? (
          <span className="ql-sit__reset">
            <button type="button" className="b2 bsm" onClick={() => { onReset(); setAsked(false); }}>처음 상태로 되돌리기</button>
            <button type="button" className="btxt" onClick={() => setAsked(false)}>그대로 두기</button>
          </span>
        ) : (
          <button type="button" className="btxt" onClick={() => setAsked(true)}>처음 상태로</button>
        )}
      </div>
    </section>
  );
}

const LEVELS: (Level | "전체")[] = ["전체", "꼭", "가끔", "드묾"];

function LabIndex({ marks }: { marks: Record<string, Mark> }) {
  const [level, setLevel] = useState<Level | "전체">("전체");
  const open = SITUATIONS.filter((s) => s.open);
  const ok = open.filter((s) => marks[s.id]?.mark === "ok").length;
  const bad = open.filter((s) => marks[s.id]?.mark === "bad").length;
  const shown = SITUATIONS.filter((s) => level === "전체" || s.level === level);
  return (
    <div className="ql">
      <header className="ph">
        <div>
          <h1>견적서 테스트 모드</h1>
          <p>상황을 고르면 그 상황의 예시 데이터로 견적서 화면이 열려요. 직접 눌러 보고, 이렇게 나와야 맞아요와 같은지 표시해 주세요.</p>
        </div>
      </header>
      <div className="ql-tiles">
        <div className="card ql-tile"><span>열어 볼 수 있는 상황</span><b>{open.length}<small> / {SITUATIONS.length}</small></b></div>
        <div className="card ql-tile"><span>맞음</span><b>{ok}</b></div>
        <div className="card ql-tile"><span>이상함</span><b>{bad}</b></div>
        <div className="card ql-tile"><span>아직 안 봄</span><b>{open.length - ok - bad}</b></div>
      </div>
      <p className="ql-muted ql-gap">검토용 예시 화면이에요. 회사, 사람, 금액은 실제 값이 아니고 저장되지 않아요. 표시와 메모는 이 기기에만 남아요.</p>
      <div className="ql-filter" role="group" aria-label="자주 겪는 정도">
        {LEVELS.map((l) => (
          <button key={l} type="button" className="chip chip--sm" aria-pressed={level === l} onClick={() => setLevel(l)}>{l}</button>
        ))}
      </div>
      {GROUPS.map((g) => {
        const rows = shown.filter((s) => s.group === g);
        if (!rows.length) return null;
        return (
          <section key={g} className="ql-grp">
            <h2>{g}</h2>
            <ul className="card card--rows ql-list">
              {rows.map((s) => {
                const m = marks[s.id]?.mark;
                return (
                  <li key={s.id} className="ql-row" data-open={s.open ? "1" : "0"}>
                    <span className="ql-row__id">{s.id}</span>
                    <div className="ql-row__body">
                      <b>{s.title}</b>
                      <p>{s.expect}</p>
                      {marks[s.id]?.memo ? <p className="ql-row__memo">메모: {marks[s.id]?.memo}</p> : null}
                    </div>
                    <div className="ql-row__side">
                      <span className="pill pill--sf">{s.level}</span>
                      {m === "ok" && <span className="pill pill--ok">맞음</span>}
                      {m === "bad" && <span className="pill pill--ink">이상함</span>}
                      {s.open ? <Link className="b2 bsm" href={labHref(s.id, s.screen ?? "check")}>열어 보기</Link> : <span className="tag">다음 차례</span>}
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
