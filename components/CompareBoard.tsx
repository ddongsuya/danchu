"use client";

import { Fragment, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { md } from "@/lib/format";
import { useToast } from "@/components/ui/Toast";
import { DETAIL_STATUS_LABEL } from "@/lib/detail-quote";
import { eulReul } from "@/lib/josa";
import {
  FAIL, SORTS, condRows, itemOf, pickCols, readBoardUrl, second, short, sortCols, togglePick, testDiffers, testIncludes, totalOf, weeksOf, writeBoardUrl,
  type BoardUrl, type CompareCol, type CompareRowDef, type SortKey,
} from "@/lib/compare-board";
import { QuotePanel, QuotePdf } from "@/components/app/QuotePanel";
import "@/components/app/compare.css";

export type { CompareCol, CompareRowDef } from "@/lib/compare-board";

const START: BoardUrl = { sort: "default", view: "all", quote: null, doc: false, pick: [] };
const NARROW = "(max-width: 959px)";
const subNarrow = (f: () => void) => { const m = window.matchMedia(NARROW); m.addEventListener("change", f); return () => m.removeEventListener("change", f); };
/** 휴대폰 폭인지. 서버 렌더는 넓은 화면으로 그린다 */
const useNarrow = () => useSyncExternalStore(subNarrow, () => window.matchMedia(NARROW).matches, () => false);
/** 패널이 닫히는 시간 (compare.css 의 .qp.is-out 과 같게). 동작 줄이기면 바로 닫는다 */
const leaveMs = () => (window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 120 : window.matchMedia(NARROW).matches ? 220 : 180);

/** 열 머리 둘째 줄: "6월 28일 회신 · 2차 7월 8일" */
function arrivedLine(c: CompareCol): string {
  const first = c.arrivedAt ? `${md(c.arrivedAt)} 회신` : "회신";
  if (!c.detail) return first;
  if (c.detail.status === "submitted") return `${first} · 2차${c.detail.at ? ` ${md(c.detail.at)}` : ""}`;
  return `${first} · ${DETAIL_STATUS_LABEL[c.detail.status]}`;
}

/**
 * 비교견적표 (2026-11-30 방향 A "조용한 작업대"). 도구 줄(전체·차이 항목, 정렬, 링크 복사) → 기관이 열인 표.
 * 열 머리 "상세"는 표 위에 겹쳐 열리는 오른쪽 드로어(휴대폰은 바닥 시트)로 열고, 닫으면 누른 "상세"로 포커스가 돌아온다.
 * 정렬·보기·휴대폰에서 고른 2곳·열린 기관은 주소(?sort=&view=&pick=#q-)에 둬서 뒤로 가기에도 남는다.
 * 다수와 다른 값은 형광펜 없이 점 + 굵게. 휴대폰은 기관 2곳을 골라 나란히 본다.
 */
export function CompareBoard({ no, cols, rows, canSelect }: { no: string; cols: CompareCol[]; rows: CompareRowDef[]; canSelect: boolean }) {
  const toast = useToast();
  const router = useRouter();
  // 불러오지 못한 부분 (기관 정보·2차 회신은 요청 전체, 기관 견적서는 열마다)
  const failedParts = [...new Set(cols.flatMap((c) => c.failed ?? []))];
  const [u, setU] = useState<BoardUrl>(START);
  const [openSame, setOpenSame] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const opener = useRef<string | null>(null);
  const leaveT = useRef<number | undefined>(undefined);
  const narrow = useNarrow();
  useEffect(() => () => window.clearTimeout(leaveT.current), []);

  useEffect(() => {
    const read = () => setU(readBoardUrl(window.location.search, window.location.hash));
    read();
    window.addEventListener("popstate", read);
    window.addEventListener("hashchange", read);
    return () => { window.removeEventListener("popstate", read); window.removeEventListener("hashchange", read); };
  }, []);

  const go = useCallback((next: BoardUrl, push = false) => {
    setU(next);
    const url = window.location.pathname + writeBoardUrl(window.location.search, next);
    if (push) window.history.pushState(null, "", url); else window.history.replaceState(null, "", url);
  }, []);

  const sorted = useMemo(() => sortCols(cols, u.sort), [cols, u.sort]);
  // 휴대폰에서 3곳 이상이면 고른 2곳만 나란히. 차이도 그 2곳 사이에서 센다
  const twoUp = narrow && sorted.length > 2;
  const shown = useMemo(() => (twoUp ? pickCols(sorted, u.pick) : sorted), [twoUp, sorted, u.pick]);
  const conds = useMemo(() => condRows(shown, rows), [shown, rows]);
  const diff = conds.filter((r) => !r.same);
  const same = conds.filter((r) => r.same);
  const many = sorted.length > 1;
  const diffTests = rows.filter((r) => testDiffers(shown, r.seq));
  const diffCount = many ? diff.length + diffTests.length : 0;
  const shownTests = u.view === "diff" ? diffTests : rows;
  const cur = u.quote ? sorted.find((c) => c.id === u.quote) ?? null : null;
  const n = shown.length;

  const open = (id: string) => { window.clearTimeout(leaveT.current); setLeaving(false); opener.current = id; go({ ...u, quote: id, doc: false }, !u.quote); };
  const close = () => {
    if (leaving) return;
    // 닫히는 움직임이 끝난 뒤 패널을 빼고, 패널을 연 "상세" 단추로 포커스를 돌려준다
    setLeaving(true);
    const id = opener.current ?? u.quote;
    leaveT.current = window.setTimeout(() => {
      setLeaving(false);
      go({ ...u, quote: null, doc: false });
      requestAnimationFrame(() => document.querySelector<HTMLButtonElement>(`[data-open-quote="${id}"]`)?.focus());
    }, leaveMs());
  };
  const step = (d: number) => {
    if (!cur) return;
    const i = sorted.findIndex((c) => c.id === cur.id);
    go({ ...u, quote: sorted[(i + d + sorted.length) % sorted.length].id, doc: false });
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      toast("링크를 복사했어요");
    } catch {
      toast("링크를 복사하지 못했어요. 주소창에서 복사해 주세요", { tone: "error" });
    }
  };

  const mark = (v: string, odd: boolean) => (odd ? <span className="cmp-dif">{v}</span> : v);
  // 줄 이름 뒤 화면 읽기용 표시. 보이는 표시는 값 앞 점 + 굵게 (형광펜·≠ 없음)
  const neq = <span className="sr-only">, 차이 있음</span>;
  const cell = (c: CompareCol, node: React.ReactNode, cls = "") => <td key={c.id} className={`${c.id === cur?.id ? "is-cur" : ""} ${cls}`.trim() || undefined}>{node}</td>;

  const table = (
    <div className="cmp-wrap" tabIndex={0} role="region" aria-label="기관별 견적 비교표">
      <table className="cmp-t" style={narrow ? undefined : { minWidth: 140 + n * 180 }}>
        <caption className="sr-only">기관별 견적 비교, 단위 원, VAT 별도</caption>
        <thead>
          <tr>
            <th scope="col" className="cmp-t__lab">항목</th>
            {shown.map((c) => (
              <th scope="col" key={c.id} className={c.id === cur?.id ? "is-cur" : undefined}>
                <span className="cmp-name">{c.name}{second(c) && <span className="cb-tag">2차</span>}{c.selected && <span className="pill pill--ok">선정</span>}</span>
                <b className="cmp-amt tnum">{totalOf(c) ? short(totalOf(c)) : "미입력"}</b>
                <small className="tnum">{arrivedLine(c)}</small>
                <small>{c.hasPdf ? "견적서 PDF" : "견적서 PDF 없음"}</small>
                {c.unavailable.length > 0 && <small className="tnum">{c.unavailable.length}건 제외 금액</small>}
                {c.failed?.includes(FAIL.doc) && <small className="cb-fail">{FAIL.doc} 불러오지 못함</small>}
                <button type="button" className="cmp-open" data-open-quote={c.id} aria-expanded={c.id === cur?.id} onClick={() => (c.id === cur?.id ? close() : open(c.id))}>상세</button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {diff.length > 0 && (
            <tr className="cmp-g"><th scope="colgroup" colSpan={n + 1}>조건<em className="tnum">{u.view === "diff" ? `차이 ${diff.length}` : `${diff.length}개`}</em></th></tr>
          )}
          {diff.map((r) => (
            <tr key={r.label}>
              <th scope="row">{r.label}{r.odd.some(Boolean) && neq}</th>
              {r.vals.map((v, i) => cell(shown[i], <>{mark(v, r.odd[i])}{r.subs[i] && <span className="cb-sub">{r.subs[i]}</span>}</>))}
            </tr>
          ))}
          <tr className="cmp-g"><th scope="colgroup" colSpan={n + 1}>시험별 금액 (원)<em className="tnum">{u.view === "diff" ? `차이 ${diffTests.length}` : `${rows.length}개`}</em></th></tr>
          {shownTests.map((r) => {
            const inc = testIncludes(shown, r.seq);
            const cells = shown.map((c) => itemOf(c, r.seq));
            const odd = testDiffers(shown, r.seq);
            return (
              <Fragment key={r.seq}>
                <tr>
                  <th scope="row">{r.name}{odd && neq}</th>
                  {cells.map((x, i) => cell(shown[i], <>{mark(x.main, odd && !x.num)}{x.sub && <span className="cb-sub">{x.sub}</span>}</>, "tnum"))}
                </tr>
                {(inc?.diff ?? []).map((d) => (
                  <tr key={`${r.seq}-${d.key}`} className="cmp-inc">
                    <th scope="row">{d.key}{d.odd.some(Boolean) && neq}</th>
                    {d.vals.map((v, i) => cell(shown[i], mark(v, d.odd[i])))}
                  </tr>
                ))}
                {u.view === "all" && inc && inc.common.length > 0 && (
                  <tr className="cmp-inc"><th scope="row">공통 포함 {inc.common.length}</th><td colSpan={n}>{inc.common.join(", ")}</td></tr>
                )}
              </Fragment>
            );
          })}
          <tr className="cmp-tot">
            <th scope="row">견적 총액 (VAT 별도)</th>
            {shown.map((c) => cell(c, totalOf(c) ? short(totalOf(c)) : "미입력", "tnum"))}
          </tr>
          <tr>
            <th scope="row">소요 기간</th>
            {shown.map((c) => cell(c, weeksOf(c) ? `${weeksOf(c)}주` : "미입력", "tnum"))}
          </tr>
          {u.view === "all" && same.length > 0 && (
            <>
              <tr className="cmp-more">
                <th scope="row" colSpan={n + 1}>
                  <button type="button" aria-expanded={openSame} onClick={() => setOpenSame((o) => !o)}>공통 항목 {same.length} · {openSame ? "접기" : "펼치기"}</button>
                </th>
              </tr>
              {openSame && same.map((r) => (
                <tr key={r.label}><th scope="row">{r.label}</th><td colSpan={n}>{r.vals[0]}</td></tr>
              ))}
            </>
          )}
        </tbody>
      </table>
    </div>
  );

  return (
    <div className="cmp">
      <div className="cmp-tools">
        {many && (
          <div className="cmp-seg" role="group" aria-label="보기">
            <button type="button" aria-pressed={u.view === "all"} onClick={() => go({ ...u, view: "all" })}>전체</button>
            <button type="button" aria-pressed={u.view === "diff"} onClick={() => go({ ...u, view: "diff" })}>차이 항목 <span className="tnum">{diffCount}</span></button>
          </div>
        )}
        {many && (
          <select className="sel cmp-sort" aria-label="정렬" value={u.sort} onChange={(e) => go({ ...u, sort: e.target.value as SortKey })}>
            {SORTS.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        )}
        <span className="cmp-tools__sp" />
        <button type="button" className="b2 bsm" onClick={copy}>링크 복사</button>
      </div>

      {failedParts.length > 0 && (
        <p className="cmp-fail" role="status">
          <span>{eulReul(failedParts.join(", "))} 불러오지 못했어요. 나머지는 그대로 볼 수 있어요.</span>
          <button type="button" className="b2 bsm" onClick={() => router.refresh()}>다시 시도</button>
        </p>
      )}

      {twoUp && (
        <div className="chips cmp-pick" role="group" aria-label="나란히 볼 기관 2곳">
          {sorted.map((c) => {
            const on = shown.includes(c);
            return <button key={c.id} type="button" className="chip chip--sm" aria-pressed={on} onClick={() => go({ ...u, pick: togglePick(shown, c.id) })}>{c.name}</button>;
          })}
        </div>
      )}

      <div className={cur ? `cmp-split${u.doc ? " is-doc" : ""}${leaving ? " is-leaving" : ""}` : undefined}>
        <div className="cmp-split__main">
          {cur && u.doc ? <QuotePdf col={cur} onBack={() => go({ ...u, doc: false })} /> : table}
        </div>
        {cur && (
          <QuotePanel
            key={cur.id}
            no={no}
            col={cur}
            rows={rows}
            canSelect={canSelect}
            modal={!u.doc}
            onClose={close}
            onPrev={() => step(-1)}
            onNext={() => step(1)}
            onDoc={() => go({ ...u, doc: true })}
          />
        )}
      </div>

      {/* 단추가 옮겨 적은 견적이 있을 때만: 약관 제8조와 같은 말 (tests/compare-rules.test.ts) */}
      {sorted.some((c) => c.operator && !c.auto) && (
        <p className="fld__help">기관이 보낸 견적서 PDF를 단추가 같은 양식으로 옮겨 정리했어요. 금액·조건이 다르면 PDF 원본이 우선하며, 옮겨 적은 내용의 오류는 비교표가 열리기 전에는 단추가 바로잡고, 열린 뒤에는 비교표를 고치지 않고 알려요.</p>
      )}
      <Link href={`/app/r/${no}/qna`} className="cb-ask">질의응답</Link>
    </div>
  );
}
