"use client";

import { bundleCut } from "@/lib/doc-bundle";
import { useEffect, useMemo, useRef, useState } from "react";
import { saveStatus } from "@/lib/cro-due";
import { OfflineBan, useLeaveGuard, useOnline } from "@/components/cro/leave-guard";
import { Ban } from "@/components/cro/CroStory";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus, Trash, X } from "@phosphor-icons/react";
import {
  blankTest, condChanges, deductOf, docTitle, docTotals, kindRows, mainAnimals, recoveryAnimals, scheduleWeeks, switchCond, testFromCatalog, testKind, testLines, uid,
  docStyle, LAYOUTS, layoutName,
  type DocData, type DocGroup, type DocHead, type DocTest, type Phase, type PhaseKind, type QuoteStyle, type Rate,
} from "@/lib/quote-doc";
import { isEmptyRules, type QuoteRules } from "@/lib/quote-rules";
import { docNoText, LOCK_TEXT, revDiff, type DocLock, type RevRow } from "@/lib/quote-revs";
import { dropTest } from "@/lib/quote-checks";
import type { CatalogRow } from "@/lib/catalog";
import { RECOVERY_KEY, recoveryLine, recoveryWeeks } from "@/lib/companions";
import { applyToTest, evaluate, hitKey, hitLabel, withAuto, type BpHit, type BpRule } from "@/lib/blueprint";
import { memoryTarget, similarQuotes, type QuoteRecord, type RecTest, type TestMemory } from "@/lib/quote-records";
import { todayKst } from "@/lib/crm-shape";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { useToast } from "@/components/ui/Toast";
import { KindTab, OrigBox, kindTabs, type KTab } from "./KindQ";
import { PD_PAGES, PdCover, PdDetailPage, PdEvalPage, PdQuotePage, pdDocTest } from "./PdPages";
import { COND_LABEL, Cover, DetailPage, GuidePage, Logo, brandVars, QuotePage, SchedulePage, condLine, guidePages, pageCount, pageKeys, type PageKey } from "./DocPages";

const n = (v: number) => v.toLocaleString("ko-KR");
const signed = (v: number) => (v < 0 ? `- ${n(-v)}` : `+ ${n(v)}`);
const digits = (s: string) => s.replace(/[^\d]/g, "").slice(0, 12);
const PHASE_LABEL: Record<PhaseKind, string> = { run: "투여와 수행", recovery: "회복", report: "준비와 보고", point: "시점" };

type Props = {
  head: DocHead;
  initial: DocData;
  style: QuoteStyle;
  catalog: CatalogRow[];
  rates: Record<string, Rate[]>;
  /** 단추 요청에 회신하는 견적서면 회신 화면 주소 */
  replyHref: string | null;
  readOnly?: boolean;
  /**
   * 지금 판이 잠긴 이유 (0056). sent: 고객관리에 보낸 날이 적힌 판, submitted: 닫힌 단추 회신에 제출한 판 (시안 c-doc ro).
   * 읽기 전용 띠와 "수정 견적 만들기"
   */
  lock?: DocLock;
  /** 지난 판을 보는 중이면 지금 판 번호 (읽기 전용) */
  oldRev?: { current: number } | null;
  /** 지난 판 목록 (최근 판 먼저) */
  revs?: RevRow[];
  /** 보는 판 바로 앞 판 (이전 판과 비교) */
  prev?: { rev: number; data: DocData } | null;
  /** 견적서별 판 고르기 (Pro, 시범 운영 중 모두) */
  canLayout?: boolean;
  /** 우리 기관 견적 설계도의 켜진 규칙 (0057, lib/blueprint). 기관 안에서만 보인다 */
  blueprint?: BpRule[];
  /** 우리 기관 지난 견적 기록 (6번, 최근 200건). AI 기억 쓰기를 꺼 두었거나 없으면 null 이고 칸을 숨긴다 */
  memory?: QuoteRecord[] | null;
};

type Mode = "edit" | "preview" | "client";
type Pane = "rail" | "desk" | "ledger";

/**
 * 견적서 편집 화면. 왼쪽 견적서 구성, 가운데 책상 위 A4 페이지를 직접 고치고, 오른쪽 금액 장부.
 * 금액은 표준가 + 달라진 곳의 추가 비용 (lib/quote-doc testLines). 800ms 뒤 자동 저장.
 * 960px 아래에서는 세 칸을 "구성 · 문서 · 금액" 전환으로 한 칸씩 보여 준다.
 */
export function DocEditor({ head: head0, initial, style: orgStyle, catalog, rates, replyHref, readOnly: ro0 = false, lock = null, oldRev = null, revs = [], prev = null, canLayout = true, blueprint = [], memory = null }: Props) {
  const router = useRouter();
  const readOnly = ro0 || !!lock || !!oldRev;
  const [revBusy, setRevBusy] = useState(false);
  const [revErr, setRevErr] = useState("");
  const curRev = head0.rev ?? 0;
  const makeRevision = async () => {
    const ok = await confirm({
      title: `수정 견적 ${docNoText({ docNo: head0.docNo, rev: curRev + 1 })}을 만들까요?`,
      body: `${docNoText(head0)}은 그대로 보관돼요. 수정 견적의 작성일은 오늘이에요.`,
      confirmLabel: "수정 견적 만들기",
    });
    if (!ok) return;
    setRevBusy(true); setRevErr("");
    const r = await fetch(`/api/cro/docs/${head0.id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "revise" }) }).catch(() => null);
    const d = (await r?.json().catch(() => ({}))) as { rev?: number; error?: string } | undefined;
    if (!r?.ok || typeof d?.rev !== "number") { setRevBusy(false); return setRevErr(d?.error || "수정 견적을 만들지 못했어요. 잠시 뒤 다시 시도해 주세요."); }
    router.push(`/cro/docs/${head0.id}/check`);
  };
  const [copyBusy, setCopyBusy] = useState(false);
  const [copyErr, setCopyErr] = useState("");
  const copyNew = async () => {
    setCopyBusy(true); setCopyErr("");
    const r = await fetch(`/api/cro/docs/${head0.id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "copy" }) }).catch(() => null);
    const d = (await r?.json().catch(() => ({}))) as { id?: string; error?: string } | undefined;
    if (!r?.ok || !d?.id) { setCopyBusy(false); return setCopyErr(d?.error || "견적서를 복사하지 못했어요. 잠시 뒤 다시 시도해 주세요."); }
    router.push(`/cro/docs/${d.id}`);
  };
  const [head, setHead] = useState<DocHead>(head0);
  const [data, setData] = useState<DocData>(initial);
  const confirm = useConfirm();
  const [page, setPage] = useState<PageKey>(initial.tests[0] ? `detail:${initial.tests[0].uid}` : "cover");
  const [mode, setMode] = useState<Mode>("edit");
  const [pane, setPane] = useState<Pane>("desk");
  const [saved, setSaved] = useState<"idle" | "saving" | "saved" | "failed">("saved");
  // 이 화면에서 마지막으로 저장한 시각 (제목 줄 "저장됨 14:02")
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [picker, setPicker] = useState(false);
  const timer = useRef<number>(0);
  const abort = useRef<AbortController | null>(null);
  const rev = useRef(0);

  const totals = useMemo(() => docTotals(data), [data]);
  const style = docStyle(orgStyle, data);
  const keys = pageKeys(data);
  const test = page.startsWith("detail:") ? data.tests.find((t) => `detail:${t.uid}` === page) ?? null : null;
  // 비슷한 지난 견적 (6번): 보고 있는 시험 하나만 센다. 우리 기관 기록만 받는다
  const mem = useMemo(() => (memory && test ? similarQuotes(memory, memoryTarget(test), todayKst()) : null), [memory, test]);

  const queue = (nextHead: DocHead, nextData: DocData) => {
    if (readOnly) return;
    const mine = ++rev.current;
    setSaved("saving");
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(async () => {
      abort.current?.abort();
      const ac = new AbortController();
      abort.current = ac;
      const ok = await fetch(`/api/cro/docs/${nextHead.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ client: nextHead.client, substance: nextHead.substance, issuedOn: nextHead.issuedOn, validUntil: nextHead.validUntil, memo: nextHead.memo, ...(nextHead.rev ? { revNote: nextHead.revNote ?? "" } : {}), data: nextData }),
        signal: ac.signal,
      }).then((r) => r.ok).catch(() => (ac.signal.aborted ? null : false));
      if (ok === null || mine !== rev.current) return;
      setSaved(ok ? "saved" : "failed");
      if (ok) setSavedAt(Date.now());
    }, 800);
  };
  useEffect(() => () => { window.clearTimeout(timer.current); abort.current?.abort(); }, []);
  useEffect(() => {
    if (saved !== "saving" && saved !== "failed") return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [saved]);

  const setDoc = (patch: Partial<DocData>) => { const next = { ...data, ...patch }; setData(next); setHead((h) => ({ ...h, title: docTitle(next) })); queue({ ...head, title: docTitle(next) }, next); };
  const setH = (patch: Partial<DocHead>) => { const next = { ...head, ...patch }; setHead(next); queue(next, data); };
  const setTest = (u: string, patch: Partial<DocTest>) => setDoc({ tests: data.tests.map((t) => (t.uid === u ? { ...t, ...patch } : t)) });
  // 기관 설계도: 시험을 넣을 때 "기본 포함" 규칙을 바로 대입하고, 나머지는 시험 카드의 칩으로 보인다 (lib/blueprint)
  const addTest = (t0: DocTest) => { const t = withAuto(blueprint, data.tests, t0, () => uid("x")); setDoc({ tests: [...data.tests, t] }); setPage(`detail:${t.uid}`); setPicker(false); setPane("desk"); };
  const [skipped, setSkipped] = useState<ReadonlySet<string>>(() => new Set());
  const hits = useMemo(() => (blueprint.length ? evaluate(blueprint, data.tests) : []), [blueprint, data.tests]);
  const bpRow = (key: string) => catalog.find((c) => c.item_key === key && c.available) ?? null;
  const applyHit = (h: BpHit) => {
    const t = data.tests.find((x) => x.uid === h.testUid);
    if (!t) return;
    if (h.action.type === "recovery") {
      // 회복시험은 본시험에 붙는 별도 줄. 기간은 시험 표준의 가장 짧은 회복시험에서 시작한다
      const byKey = new Map<string, CatalogRow[]>();
      for (const c of catalog) byKey.set(c.item_key, [...(byKey.get(c.item_key) ?? []), c]);
      const w = recoveryWeeks(t, byKey)[0]?.w;
      if (!w) return;
      const at = data.tests.indexOf(t) + 1;
      return setDoc({ tests: [...data.tests.slice(0, at), recoveryLine({ byKey, rates: new Map(Object.entries(rates)) }, t, w), ...data.tests.slice(at)] });
    }
    if (h.action.type !== "test") {
      const next = applyToTest(t, h.action, () => uid("x"));
      return setTest(t.uid, { evals: next.evals, extras: next.extras });
    }
    const row = bpRow(h.action.itemKey);
    if (!row) return;
    const added = withAuto(blueprint, data.tests, testFromCatalog(row, rates[row.item_key] ?? []), () => uid("x"));
    const at = data.tests.indexOf(t) + (h.action.before ? 0 : 1);
    setDoc({ tests: [...data.tests.slice(0, at), added, ...data.tests.slice(at)] });
  };
  const removeTest = async (t: DocTest) => {
    if (!(await confirm({ title: `"${t.title}" 시험을 견적서에서 뺄까요?`, body: "이 시험에 입력한 설계와 금액도 함께 빠집니다.", confirmLabel: "빼기", danger: true }))) return;
    const rest = dropTest(data.tests, t.uid);
    setDoc({ tests: rest });
    setPage(rest[0] ? `detail:${rest[0].uid}` : "cover");
  };
  const move = (t: DocTest, dir: -1 | 1) => {
    const i = data.tests.findIndex((x) => x.uid === t.uid);
    const j = i + dir;
    if (j < 0 || j >= data.tests.length) return;
    const next = [...data.tests];
    [next[i], next[j]] = [next[j], next[i]];
    setDoc({ tests: next });
  };

  // 효력 시험 하나 + 단가표 방식이면 PDF와 같은 효력 견적서 4쪽 (표지, 견적서, 시험 구성, 평가항목)
  const pdx = useMemo(() => pdDocTest(data), [data]);
  const total = pdx ? PD_PAGES : pageCount(data);
  const pageNo = pdx ? (page === "cover" ? 1 : page === "quote" ? 2 : page === "schedule" ? 4 : 3) : keys.indexOf(page) + 1;
  const guides = pdx ? [] : guidePages(data);
  const gk = page.startsWith("guide:") ? Number(page.slice(6)) : -1;
  const guide = gk >= 0 ? guides[gk] ?? null : null;
  const guideEl = guide && <GuidePage head={head} items={guide} part={gk} parts={guides.length} style={style} i={pageNo} total={total} data={data} />;
  const pdp = pdx && { head, data, t: pdx.t, q: pdx.q, style };
  const pdFix = pdx && !readOnly && <div className="qed__pdfix"><Link className="b2 bsm" href={`/cro/docs/${head.id}/fill?step=detail`}>요청 반영에서 고치기</Link></div>;
  const section = pdx ? (page === "cover" ? "1부 · 표지" : page === "quote" ? "2부 · 견적서" : page === "schedule" ? "4부 · 평가항목" : "3부 · 시험 구성") : page === "cover" ? "1부 · 표지" : page === "quote" ? "2부 · 견적서" : page === "schedule" ? "4부 · 시험 수행 일정표" : gk >= 0 ? "5부 · 시험 안내" : `3부 · 시험 ${data.tests.findIndex((t) => t.uid === test?.uid) + 1} / ${data.tests.length}`;
  const savedLabel = readOnly ? "읽기 전용" : saveStatus(saved, savedAt);
  // 나가기 확인 · 연결 끊김 띠 (시안 c-doc~leave · c-doc~off)
  useLeaveGuard({ dirty: !readOnly && saved !== "saved" && saved !== "idle", what: "견적서", savedAt });
  const online = useOnline();

  return (
    <div className="qed" data-pane={pane}>
      <header className="qed__bar">
        <div className="qed__crumb">
          <Link href="/cro/docs" className="qed__back">견적서</Link>
          <span aria-hidden="true">/</span>
          <b className="qed__title">{head.title}</b>
          {head.rfqNo ? <span className="qed__tag">단추 요청 {head.rfqNo}에 회신</span> : <span className="qed__tag">단추 밖 견적</span>}
          <span className="qed__no tnum">{docNoText(head)}</span>
        </div>
        <div className="qed__actions">
          <span role="status" className="qed__saved" data-s={saved}>{savedLabel}</span>
          {!readOnly && <Link className="b2 bsm" href={`/cro/docs/${head.id}/fill`}>질문으로 채우기</Link>}
          <a className="b2 bsm" href={`/api/cro/docs/${head.id}/xlsx${oldRev ? `?rev=${head.rev ?? 0}` : ""}`}>엑셀 내려받기</a>
          <Link className="b2 bsm" href={`/cro/docs/${head.id}/print${oldRev ? `?rev=${head.rev ?? 0}` : ""}`}>PDF 미리보기</Link>
          {replyHref && lock !== "submitted" && !oldRev && <Link className="b1 bsm" href={replyHref}>회신에 첨부</Link>}
        </div>
      </header>
      {!readOnly && (saved === "failed" || !online) && <OfflineBan savedAt={savedAt} onRetry={() => queue(head, data)} />}
      {oldRev ? (
        <Ban action={<Link className="b2 bsm" href={`/cro/docs/${head.id}`}>최근 견적서 보기</Link>}>
          {docNoText(head)} · 이전 견적서라 고칠 수 없어요. 최근 견적서: {docNoText({ docNo: head.docNo, rev: oldRev.current })}
        </Ban>
      ) : lock ? (
        <Ban action={ro0 ? undefined : (
          <span className="qed__banact">
            <button type="button" className="b1 bsm" disabled={revBusy} onClick={makeRevision}>{revBusy ? "만드는 중" : "수정 견적 만들기"}</button>
            {lock === "submitted" && <button type="button" className="b2 bsm" disabled={copyBusy} onClick={copyNew}>{copyBusy ? "복사하는 중" : "복사해 새로 만들기"}</button>}
          </span>
        )}>
          {LOCK_TEXT[lock]}{revErr ? ` ${revErr}` : ""}{copyErr ? ` ${copyErr}` : ""}
        </Ban>
      ) : null}

      <div className="qed__panes" role="tablist" aria-label="화면 나누기">
        {([["rail", "구성"], ["desk", "문서"], ["ledger", "금액"]] as [Pane, string][]).map(([k, label]) => (
          <button key={k} type="button" role="tab" aria-selected={pane === k} onClick={() => setPane(k)}>{label}{k === "ledger" ? <span className="tnum"> {n(totals.grand)}</span> : null}</button>
        ))}
      </div>

      <div className="qed__grid">
        {/* 왼쪽: 견적서 구성 */}
        <aside className="qed__rail" aria-label="견적서 구성">
          <h2 className="qed__h">견적서 구성</h2>
          <nav className="qed__toc">
            <Toc on={page === "cover"} onClick={() => { setPage("cover"); setPane("desk"); }} title="표지" sub="의뢰자, 견적번호" thumb="cover" />
            <Toc on={page === "quote"} onClick={() => { setPage("quote"); setPane("desk"); }} title="견적서" sub={`시험 ${data.tests.length}건 · 합계`} thumb="quote" />
            <Toc on={!!test} onClick={() => { if (data.tests[0]) { setPage(`detail:${data.tests[0].uid}`); setPane("desk"); } }} title={pdx ? "시험 구성" : "시험 상세 설명"} sub={pdx ? "스키마, 군 구성" : data.tests.length ? "시험 설계 편집" : "시험 없음"} thumb="detail" />
            {!pdx && data.tests.length > 0 && (
              <ol className="qed__tests">
                {data.tests.map((t) => {
                  const ch = testLines(t, data.rules).changes;
                  return (
                    <li key={t.uid}>
                      <button type="button" aria-current={test?.uid === t.uid ? "true" : undefined} onClick={() => { setPage(`detail:${t.uid}`); setPane("desk"); }}>
                        <b>{t.title}</b>
                        <span>{ch ? `변경 ${ch}` : "변경 없음"}</span>
                      </button>
                    </li>
                  );
                })}
              </ol>
            )}
            {pdx
              ? <Toc on={page === "schedule"} onClick={() => { setPage("schedule"); setPane("desk"); }} title="평가항목" sub={`${(pdx.t.kd?.pd?.evals ?? []).filter((e) => !e.optional).length}개 항목`} thumb="schedule" />
              : <Toc on={page === "schedule"} onClick={() => { setPage("schedule"); setPane("desk"); }} title="시험 수행 일정표" sub={scheduleWeeks(data) ? `착수부터 최종 보고서까지 ${scheduleWeeks(data)}주` : "시험 없음"} thumb="schedule" />}
            {guides.length > 0 && <Toc on={gk >= 0} onClick={() => { setPage("guide:0"); setPane("desk"); }} title="시험 안내" sub={`시험 종류 ${guides.flat().length}건`} thumb="detail" />}
            {guides.length > 1 && (
              <ol className="qed__tests">
                {guides.map((items, k) => (
                  <li key={k}>
                    <button type="button" aria-current={gk === k ? "true" : undefined} onClick={() => { setPage(`guide:${k}`); setPane("desk"); }}>
                      <b>{k + 1}쪽</b>
                      <span>{items.map((x) => x.g.name).join(", ")}</span>
                    </button>
                  </li>
                ))}
              </ol>
            )}
          </nav>
          {!readOnly && <button type="button" className="qed__add" onClick={() => setPicker(true)}><Plus size={16} aria-hidden="true" />시험 추가</button>}
          <p className="qed__railnote">시험을 추가하면 시험 표준의 <b>표준가와 포함 범위</b>로 채워져요. 달라진 곳만 추가 비용으로 계산해요.</p>
        </aside>

        {/* 가운데: 책상 위 페이지 */}
        <main className="qed__desk">
          <div className="qed__deskbar">
            <p><b>{section}</b>{mode === "edit" && test ? <> 표준가 포함 범위에서 <mark>달라진 곳</mark>을 표시해요</> : null}</p>
            <div className="qed__seg" role="tablist" aria-label="보기">
              <button type="button" role="tab" aria-selected={mode === "edit"} onClick={() => setMode("edit")}>편집</button>
              <button type="button" role="tab" aria-selected={mode === "preview"} onClick={() => setMode("preview")}>PDF 미리보기</button>
              {head.rfqNo && <button type="button" role="tab" aria-selected={mode === "client"} onClick={() => setMode("client")}>의뢰자 화면</button>}
            </div>
          </div>

          {mode === "client" ? (
            <ClientView data={data} rfqNo={head.rfqNo ?? ""} />
          ) : pdp ? (
            <div className="qed__paper">
              {page === "cover" && (mode === "edit" ? <CoverEdit head={head} setH={setH} readOnly={readOnly} style={style} data={data} total={total} pv={<PdCover {...pdp} />} /> : <PdCover {...pdp} />)}
              {page === "quote" && (mode === "edit" ? <QuoteEdit head={head} data={data} setDoc={setDoc} style={style} total={total} readOnly={readOnly} pv={<PdQuotePage {...pdp} i={2} />} /> : <PdQuotePage {...pdp} i={2} />)}
              {test && <>{mode === "edit" && pdFix}<PdDetailPage {...pdp} i={3} /></>}
              {page === "schedule" && <>{mode === "edit" && pdFix}<PdEvalPage {...pdp} i={4} /></>}
            </div>
          ) : mode === "preview" ? (
            <div className="qed__paper">
              {page === "cover" && <Cover head={head} data={data} style={style} i={1} total={total} />}
              {page === "quote" && <QuotePage head={head} data={data} style={style} i={2} total={total} />}
              {test && <DetailPage head={head} t={test} idx={data.tests.indexOf(test)} count={data.tests.length} style={style} i={pageNo} total={total} data={data} />}
              {page === "schedule" && <SchedulePage head={head} data={data} style={style} i={3 + data.tests.length} total={total} />}
              {guideEl}
            </div>
          ) : (
            <div className="qed__paper">
              {page === "cover" && <CoverEdit head={head} setH={setH} readOnly={readOnly} style={style} data={data} total={total} />}
              {page === "quote" && <QuoteEdit head={head} data={data} setDoc={setDoc} style={style} total={total} readOnly={readOnly} />}
              {test && <TestEdit t={test} idx={data.tests.indexOf(test)} count={data.tests.length} head={head} style={style} set={(p) => setTest(test.uid, p)} onRemove={() => removeTest(test)} onMove={(d) => move(test, d)} pageNo={pageNo} total={total} readOnly={readOnly} rules={data.rules}
                bp={hits.filter((h) => h.testUid === test.uid && !h.done && !skipped.has(hitKey(h)))} onBp={applyHit} onSkip={(h) => setSkipped((s) => new Set(s).add(hitKey(h)))} hasRow={(k) => !!bpRow(k)}  mem={mem} />}
              {page === "schedule" && <ScheduleEdit data={data} setTest={setTest} head={head} style={style} total={total} readOnly={readOnly} />}
              {guideEl}
              {page.startsWith("detail:") && !test && <div className="qd"><p className="qed__empty">아직 시험이 없어요.</p></div>}
            </div>
          )}
        </main>

        {/* 오른쪽: 금액 장부 */}
        <aside className="qed__ledger" aria-label="금액">
          {test && <TestLedger t={test} set={(p) => setTest(test.uid, p)} readOnly={readOnly} rules={data.rules} />}

          <section className="qed__sec">
            <div className="qed__sech"><h2 className="qed__h">의뢰자에게 보이는 항목</h2><span>이 견적서만</span></div>
            <Check on={data.visible.perTest} disabled={readOnly} onChange={(v) => setDoc({ visible: { ...data.visible, perTest: v } })}>시험별 금액</Check>
            <Check on={data.visible.adjust} disabled={readOnly || !data.visible.perTest} onChange={(v) => setDoc({ visible: { ...data.visible, adjust: v } })}>추가 비용 내역</Check>
            <Check on={data.visible.formula} disabled={readOnly || !data.visible.perTest || !data.visible.adjust} onChange={(v) => setDoc({ visible: { ...data.visible, formula: v } })}>단가와 계산식</Check>
            {!pdx && <Check on={data.visible.guide !== false} disabled={readOnly} onChange={(v) => { setDoc({ visible: { ...data.visible, guide: v } }); if (!v && gk >= 0) setPage("schedule"); }}>시험 안내 (5부)</Check>}
          </section>

          {canLayout && !pdx && (
            <section className="qed__sec">
              <div className="qed__sech"><h2 className="qed__h">견적서 판</h2><span>이 견적서만</span></div>
              <div className="chips qed__layouts" role="radiogroup" aria-label="견적서 판">
                <button type="button" role="radio" className="chip" aria-checked={!data.layout} disabled={readOnly} onClick={() => { setDoc({ layout: null }); if (mode === "edit") setMode("preview"); }}>기관 기본 · {layoutName(orgStyle.layout)}</button>
                {LAYOUTS.map((l) => <button key={l.key} type="button" role="radio" className="chip" aria-checked={data.layout === l.key} disabled={readOnly} onClick={() => { setDoc({ layout: l.key }); if (mode === "edit") setMode("preview"); }}>{l.name}</button>)}
              </div>
            </section>
          )}

          <section className="qed__sec">
            <div className="qed__sech"><h2 className="qed__h">견적서 전체</h2><span>원, VAT 별도</span></div>
            <table className="qed__sum">
              <tbody>
                {data.tests.map((t) => {
                  const c = testLines(t, data.rules);
                  return <tr key={t.uid}><td><button type="button" onClick={() => { setPage(`detail:${t.uid}`); setPane("desk"); }}>{t.title}</button>{c.changes > 0 && <small> 변경 {c.changes}</small>}</td><td className="tnum">{n(c.total)}</td></tr>;
                })}
                {!data.tests.length && <tr><td colSpan={2} className="qed__muted">아직 시험이 없어요.</td></tr>}
              </tbody>
              <tbody className="qed__sumfoot">
                {(totals.discount > 0 || totals.rounding !== 0) && <tr><td>시험 금액 합계</td><td className="tnum">{n(totals.sum)}</td></tr>}
                <tr>
                  <td><label htmlFor="qed-discount">할인</label></td>
                  <td><input id="qed-discount" className="qed__num" inputMode="numeric" disabled={readOnly} value={data.discount ? n(data.discount) : ""} placeholder="0" onChange={(e) => setDoc({ discount: Number(digits(e.target.value) || 0) })} /></td>
                </tr>
                {data.bundle && <tr><td>묶음 {data.bundle.mode === "rate" ? `할인 ${data.bundle.value}%` : "고정가"} {!readOnly && <button type="button" onClick={() => setDoc({ bundle: null })}>빼기</button>}</td><td className="tnum">- {n(bundleCut(data.bundle, totals.tests))}</td></tr>}
                {totals.overLimit && (
                  <tr className="qed__limit">
                    <td colSpan={2}>
                      <p className="qed__warn">할인이 기관 한도 {data.rules?.discountLimit}%를 넘었어요. 저장은 되고, 넘은 이유를 적어 두면 나중에 확인할 수 있어요.</p>
                      <label htmlFor="qed-dreason" className="qed__muted">한도를 넘은 이유 (의뢰자에게는 보이지 않아요)</label>
                      <input id="qed-dreason" className="qed__in" disabled={readOnly} value={data.discountReason ?? ""} placeholder="예: 3건 묶음 계약" onChange={(e) => setDoc({ discountReason: e.target.value.slice(0, 300) })} />
                    </td>
                  </tr>
                )}
                {totals.rounding !== 0 && <tr><td>단수 정리</td><td className="tnum">{signed(totals.rounding)}</td></tr>}
                <tr><td>공급가액</td><td className="tnum">{n(totals.supply)}</td></tr>
                <tr><td>부가세 (10%)</td><td className="tnum">{n(totals.vat)}</td></tr>
                <tr className="qed__grand"><td>합계금액</td><td className="tnum">{n(totals.grand)}</td></tr>
              </tbody>
            </table>
            <p className="qed__muted">{head.validUntil ? <>견적 유효기간 <b className="tnum">{head.validUntil}</b>까지</> : "견적 유효기간은 표지에서 정해요"}{scheduleWeeks(data) ? <> · 착수부터 최종 보고서까지 <b>{scheduleWeeks(data)}주</b></> : null}</p>
            <RulesNote data={data} org={orgStyle.rules} readOnly={readOnly} onApply={(r) => setDoc({ rules: r })} />
          </section>

          {(revs.length > 0 || (head.rev ?? 0) > 0) && <RevSection head={head} data={data} oldRev={oldRev} revs={revs} prev={prev} locked={!!lock} />}

          <section className="qed__memo">
            <div className="qed__sech"><label className="qed__h" htmlFor="qed-memo">내부 메모</label><span>의뢰자에게 보이지 않아요</span></div>
            <textarea id="qed-memo" rows={3} disabled={readOnly} value={head.memo} placeholder="예: TK 채혈 시점은 의뢰자 확인 뒤 확정" onChange={(e) => setH({ memo: e.target.value.slice(0, 2000) })} />
          </section>
          {!readOnly && <DocMenu id={head.id} onDone={(href) => router.push(href)} />}
        </aside>
      </div>

      {picker && <TestPicker catalog={catalog} rates={rates} onAdd={addTest} onClose={() => setPicker(false)} />}
    </div>
  );
}

/** 판 기록과 이전 판과 비교 (0056). 지금 판을 고치는 동안 비교는 고친 값으로 바로 바뀐다 */
function RevSection({ head, data, oldRev, revs, prev, locked }: { head: DocHead; data: DocData; oldRev: { current: number } | null; revs: RevRow[]; prev: { rev: number; data: DocData } | null; locked: boolean }) {
  const cur = oldRev ? oldRev.current : head.rev ?? 0;
  const shown = head.rev ?? 0;
  const diff = prev ? revDiff(prev.data, data) : null;
  const revName = (rev: number) => docNoText({ docNo: head.docNo, rev });
  const delta = (a: number | null, b: number | null) => (a !== null && b !== null ? b - a : null);
  return (
    <section className="qed__sec">
      <div className="qed__sech"><h2 className="qed__h">수정 견적</h2></div>
      <ol className="qed__revs">
        <li aria-current={!oldRev ? "true" : undefined}>
          {oldRev ? <Link href={`/cro/docs/${head.id}`}>{revName(cur)}</Link> : <b>{revName(cur)}</b>}
          <span>{oldRev ? "최근" : <>최근 · <span className="tnum">{head.issuedOn}</span>{locked ? " · 잠김" : ""}</>}</span>
          <span className="tnum">{oldRev ? "" : n(docTotals(data).supply)}</span>
        </li>
        {revs.map((r) => (
          <li key={r.rev} aria-current={oldRev && shown === r.rev ? "true" : undefined}>
            {oldRev && shown === r.rev ? <b>{revName(r.rev)}</b> : <Link href={`/cro/docs/${head.id}?rev=${r.rev}`}>{revName(r.rev)}</Link>}
            <span><span className="tnum">{r.issuedOn}</span>{r.sentAt ? " · 보냄" : ""}</span>
            <span className="tnum">{n(r.supply)}</span>
          </li>
        ))}
      </ol>
      {diff && prev && (
        <div className="qed__cmp">
          <h3 className="qed__cmph">이전 견적서와 비교 <span>{revName(prev.rev)} → {revName(shown)}</span></h3>
          {diff.rows.length === 0 && !diff.discount && diff.before === diff.after ? (
            <p className="qed__muted">금액 차이 없음</p>
          ) : (
            <table className="qed__sum qed__cmpt">
              <tbody>
                {diff.rows.map((r) => (
                  <tr key={r.key}>
                    <td>{r.title}<small>{r.before === null ? " 추가" : r.after === null ? " 빠짐" : ""}</small></td>
                    <td className="tnum">{signed(delta(r.before, r.after) ?? (r.after ?? -(r.before ?? 0)))}</td>
                  </tr>
                ))}
                {diff.discount && <tr><td>할인 <small className="tnum">{n(diff.discount.before)} → {n(diff.discount.after)}</small></td><td className="tnum">{signed(diff.discount.before - diff.discount.after)}</td></tr>}
              </tbody>
              <tbody className="qed__sumfoot">
                <tr><td>공급가액 <small className="tnum">{n(diff.before)} → {n(diff.after)}</small></td><td className="tnum">{signed(diff.after - diff.before)}</td></tr>
              </tbody>
            </table>
          )}
        </div>
      )}
    </section>
  );
}

function Toc({ on, onClick, title, sub, thumb }: { on: boolean; onClick: () => void; title: string; sub: string; thumb: "cover" | "quote" | "detail" | "schedule" }) {
  return (
    <button type="button" className="qed__toci" aria-current={on ? "true" : undefined} onClick={onClick}>
      <span className="qed__thumb" data-k={thumb} aria-hidden="true"><i /><i /><i /><i /></span>
      <span><b>{title}</b><small>{sub}</small></span>
    </button>
  );
}

function Check({ on, disabled, onChange, children }: { on: boolean; disabled?: boolean; onChange: (v: boolean) => void; children: React.ReactNode }) {
  return (
    <label className="qed__ck">
      <input type="checkbox" checked={on} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span>{children}</span>
    </label>
  );
}

/** 점선 칸: 문서 위에서 바로 고치는 글자 칸. 표준과 다르면 형광펜 + 원래 값 취소선 */
function Field({ value, was, onChange, label, disabled, wide, mono, placeholder }: { value: string; was?: string; onChange: (v: string) => void; label: string; disabled?: boolean; wide?: boolean; mono?: boolean; placeholder?: string }) {
  const changed = was !== undefined && was !== value;
  return (
    <span className="qed__fld" data-wide={wide ? "1" : undefined}>
      {changed && <s className="qed__was">{was || "없음"}</s>}
      <input aria-label={label} className={`qed__in${changed ? " is-ch" : ""}${mono ? " tnum" : ""}`} value={value} disabled={disabled} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
    </span>
  );
}

function NumCell({ value, was, onChange, label, disabled }: { value: number; was?: number; onChange: (v: number) => void; label: string; disabled?: boolean }) {
  const changed = was !== undefined && was !== value;
  return (
    <td className="qed__ncell">
      {changed && <s className="qed__was">{was === 0 ? "-" : was}</s>}
      <input aria-label={label} className={`qed__nin tnum${changed ? " is-ch" : ""}`} inputMode="numeric" disabled={disabled} value={value ? String(value) : ""} placeholder="0" onChange={(e) => onChange(Number(digits(e.target.value).slice(0, 3) || 0))} />
    </td>
  );
}

function PageHead({ head, style, right }: { head: DocHead; style: QuoteStyle; right?: React.ReactNode }) {
  return (
    <header className="qd__head" data-pos={style.logoPos}>
      <Logo style={style} />
      <div className="qd__meta">{right ?? <><div>견적번호 <span className="qd__num">{docNoText(head)}</span></div><div>작성일 <span className="qd__num">{head.issuedOn}</span></div></>}</div>
    </header>
  );
}

function CoverEdit({ head, setH, readOnly, style, data, total, pv }: { head: DocHead; setH: (p: Partial<DocHead>) => void; readOnly: boolean; style: QuoteStyle; data: DocData; total: number; pv?: React.ReactNode }) {
  return (
    <>
      <section className="qd qd--edit" style={brandVars(style)}>
        <PageHead head={head} style={style} right={<div>견적번호 <span className="qd__num">{docNoText(head)}</span></div>} />
        <h1 className="qd__h1">표지</h1>
        <p className="qd__lead">점선 칸을 눌러 수정해요. 공급자 정보와 로고는 <Link href="/cro/docs/style">견적서 양식</Link>에서 정해요.</p>
        <dl className="qed__kv">
          <div><dt>의뢰자</dt><dd><Field label="의뢰자" value={head.client} disabled={readOnly} wide placeholder="회사명 또는 단추 요청 번호" onChange={(v) => setH({ client: v.slice(0, 200) })} /></dd></div>
          <div><dt>시험물질</dt><dd><Field label="시험물질" value={head.substance} disabled={readOnly} wide placeholder="예: 물질 코드" onChange={(v) => setH({ substance: v.slice(0, 200) })} /></dd></div>
          <div><dt>작성일</dt><dd><input className="qed__in tnum" type="date" aria-label="작성일" disabled={readOnly} value={head.issuedOn} onChange={(e) => e.target.value && setH({ issuedOn: e.target.value })} /></dd></div>
          <div><dt>견적 유효기간</dt><dd><input className="qed__in tnum" type="date" aria-label="견적 유효기간" disabled={readOnly} value={head.validUntil ?? ""} onChange={(e) => setH({ validUntil: e.target.value || null })} />까지</dd></div>
          {(head.rev ?? 0) > 0 && <div><dt>변경 사유</dt><dd><Field label="변경 사유" value={head.revNote ?? ""} disabled={readOnly} wide placeholder="예: 반복투여 4주를 13주로 변경" onChange={(v) => setH({ revNote: v.slice(0, 200) })} /></dd></div>}
        </dl>
      </section>
      <p className="qed__under">PDF에서는 이렇게 보여요</p>
      {pv ?? <Cover head={head} data={data} style={style} i={1} total={total} />}
    </>
  );
}

function QuoteEdit({ head, data, setDoc, style, total, readOnly, pv }: { head: DocHead; data: DocData; setDoc: (p: Partial<DocData>) => void; style: QuoteStyle; total: number; readOnly: boolean; pv?: React.ReactNode }) {
  const setT = (k: keyof DocData["terms"], v: string) => setDoc({ terms: { ...data.terms, [k]: v } });
  return (
    <>
      <section className="qd qd--edit" style={brandVars(style)}>
        <PageHead head={head} style={style} />
        <h1 className="qd__h1">거래 조건</h1>
        <p className="qd__lead">견적 내역과 금액은 시험 상세 설명에서 고친 대로 채워져요. 기본 문구는 <Link href="/cro/docs/style">견적서 양식</Link>에서 정해요.</p>
        <dl className="qed__kv">
          <div><dt>결제 조건</dt><dd><Field label="결제 조건" value={data.terms.pay} disabled={readOnly} wide placeholder="예: 계약 시 50%, 최종 보고서 제출 시 50%" onChange={(v) => setT("pay", v.slice(0, 300))} /></dd></div>
          <div><dt>별도 비용</dt><dd><Field label="별도 비용" value={data.terms.extra} disabled={readOnly} wide placeholder="예: 시험물질 운송, 영문 보고서" onChange={(v) => setT("extra", v.slice(0, 300))} /></dd></div>
          <div><dt>비고</dt><dd><Field label="비고" value={data.terms.note} disabled={readOnly} wide placeholder="예: 시험 설계가 바뀌면 수정 견적서를 다시 드립니다." onChange={(v) => setT("note", v.slice(0, 600))} /></dd></div>
        </dl>
      </section>
      <p className="qed__under">PDF에서는 이렇게 보여요</p>
      {pv ?? <QuotePage head={head} data={data} style={style} i={2} total={total} />}
    </>
  );
}

function TestEdit({ t, idx, count, head, style, set, onRemove, onMove, pageNo, total, readOnly, rules, bp = [], onBp, onSkip, hasRow, mem = null }: { rules?: QuoteRules | null; mem?: TestMemory | null; bp?: BpHit[]; onBp?: (h: BpHit) => void; onSkip?: (h: BpHit) => void; hasRow?: (itemKey: string) => boolean; t: DocTest; idx: number; count: number; head: DocHead; style: QuoteStyle; set: (p: Partial<DocTest>) => void; onRemove: () => void; onMove: (d: -1 | 1) => void; pageNo: number; total: number; readOnly: boolean }) {
  const stdById = new Map(t.std.groups.map((g) => [g.id, g]));
  const rec = t.groups.some((g) => g.rm + g.rf > 0) || t.std.groups.some((g) => g.rm + g.rf > 0);
  const setG = (id: string, p: Partial<DocGroup>) => set({ groups: t.groups.map((g) => (g.id === id ? { ...g, ...p } : g)) });
  const addGroup = () => {
    const last = t.groups[t.groups.length - 1];
    const per = t.std.groups[0]?.m ?? last?.m ?? 0;
    const g: DocGroup = { id: uid("g"), label: `G${t.groups.length + 1} 시험군`, dose: "", m: per, f: per, rm: 0, rf: 0 };
    set({ groups: [...t.groups, g] });
  };
  const total0 = mainAnimals(t.std.groups) + recoveryAnimals(t.std.groups);
  const total1 = mainAnimals(t.groups) + recoveryAnimals(t.groups);
  const ch = condChanges(t);
  const added = t.evals.filter((e) => e.on && !e.base).length;
  const qtyRates = t.rates.filter((r) => r.kind === "qty");
  const kind = testKind(t);
  return (
    <section className="qd qd--edit" style={brandVars(style)}>
      <PageHead head={head} style={style} />
      <div className="qed__testtop">
        <p className="qd__cap">시험 {idx + 1} / {count}</p>
        {!readOnly && (
          <div className="qed__testtools">
            <button type="button" className="btxt" disabled={idx === 0} onClick={() => onMove(-1)}>앞으로</button>
            <button type="button" className="btxt" disabled={idx === count - 1} onClick={() => onMove(1)}>뒤로</button>
            <button type="button" className="btxt" onClick={onRemove}><Trash size={14} aria-hidden="true" /> 이 시험 빼기</button>
          </div>
        )}
      </div>
      <input className="qed__h1in" aria-label="시험 이름" value={t.title} disabled={readOnly} onChange={(e) => set({ title: e.target.value.slice(0, 160) })} />
      <input className="qed__subin" aria-label="시험 부제" value={t.subtitle} disabled={readOnly} placeholder="예: 설치류(랫드) · 경구 · GLP" onChange={(e) => set({ subtitle: e.target.value.slice(0, 160) })} />

      <div className="qed__h2row"><h2 className="qd__h2">시험 조건</h2><span>점선 칸을 눌러 수정해요{ch.length ? ` · 변경 ${ch.length}` : ""}</span></div>
      <dl className="qed__cond">
        {COND_LABEL.map(([k, label]) => {
          // 시험 목록에서 여러 개 체크한 동물종·경로는 고르기. 바꾸면 그 조건의 표준가·단가로 다시 계산한다
          const opts = k === "species" ? t.std.choices?.species : k === "route" ? t.std.choices?.routes : undefined;
          if (opts && opts.length > 1) {
            return (
              <div key={k}><dt>{label}</dt><dd>
                <select aria-label={label} className="qed__in qed__sel" value={t.cond[k]} disabled={readOnly} onChange={(e) => set(switchCond(t, { [k]: e.target.value }))}>
                  {(opts.includes(t.cond[k]) ? opts : [t.cond[k], ...opts]).map((o) => <option key={o} value={o}>{o}</option>)}
                </select>
              </dd></div>
            );
          }
          return <div key={k}><dt>{label}</dt><dd><Field label={label} value={t.cond[k]} was={t.catalogId ? t.std.cond[k] : undefined} disabled={readOnly} wide onChange={(v) => set({ cond: { ...t.cond, [k]: v.slice(0, 160) } })} /></dd></div>;
        })}
      </dl>

      {!readOnly && bp.length > 0 && onBp && <BlueprintHits hits={bp} onApply={onBp} onSkip={onSkip} hasRow={hasRow} />}
      {!readOnly && mem && <MemoryPanel mem={mem} />}

      {kind !== "tox" && t.kd && <KindEdit t={t} set={set} readOnly={readOnly} rules={rules} />}

      {(t.groups.length > 0 || t.std.groups.length > 0 || kind === "tox") && (
        <>
          <div className="qed__h2row"><h2 className="qd__h2">군 구성</h2><span className="tnum">총 {total0 !== total1 ? <>{total0} → <mark>{total1}</mark></> : total1}마리</span></div>
          <div className="qed__tblwrap">
            <table className="qd__groups qed__groups">
              <thead>
                {rec && <tr><th /><th /><th colSpan={2} className="c">본시험군</th><th colSpan={2} className="c">회복군</th><th /><th /></tr>}
                <tr><th>군</th><th>용량</th><th className="r">수컷</th><th className="r">암컷</th>{rec && <><th className="r">수컷</th><th className="r">암컷</th></>}<th className="r">합계</th><th /></tr>
              </thead>
              <tbody>
                {t.groups.map((g) => {
                  const s = stdById.get(g.id);
                  return (
                    <tr key={g.id} className={s ? undefined : "is-new"}>
                      <td><input aria-label="군 이름" className="qed__in" value={g.label} disabled={readOnly} onChange={(e) => setG(g.id, { label: e.target.value.slice(0, 40) })} />{!s && <small className="qed__newtag">추가</small>}</td>
                      <td><input aria-label={`${g.label} 용량`} className="qed__in tnum" value={g.dose} disabled={readOnly} placeholder="mg/kg/일" onChange={(e) => setG(g.id, { dose: e.target.value.slice(0, 40) })} /></td>
                      <NumCell label={`${g.label} 수컷`} value={g.m} was={s?.m} disabled={readOnly} onChange={(v) => setG(g.id, { m: v })} />
                      <NumCell label={`${g.label} 암컷`} value={g.f} was={s?.f} disabled={readOnly} onChange={(v) => setG(g.id, { f: v })} />
                      {rec && <NumCell label={`${g.label} 회복 수컷`} value={g.rm} was={s ? s.rm : 0} disabled={readOnly} onChange={(v) => setG(g.id, { rm: v })} />}
                      {rec && <NumCell label={`${g.label} 회복 암컷`} value={g.rf} was={s ? s.rf : 0} disabled={readOnly} onChange={(v) => setG(g.id, { rf: v })} />}
                      <td className="r tnum">{g.m + g.f + g.rm + g.rf}</td>
                      <td>{!readOnly && <button type="button" className="qed__x" aria-label={`${g.label} 빼기`} onClick={() => set({ groups: t.groups.filter((x) => x.id !== g.id) })}><X size={14} /></button>}</td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot><tr><td>합계</td><td /><td className="r tnum">{t.groups.reduce((a, g) => a + g.m, 0)}</td><td className="r tnum">{t.groups.reduce((a, g) => a + g.f, 0)}</td>{rec && <><td className="r tnum">{t.groups.reduce((a, g) => a + g.rm, 0)}</td><td className="r tnum">{t.groups.reduce((a, g) => a + g.rf, 0)}</td></>}<td className="r tnum">{total1}</td><td /></tr></tfoot>
            </table>
          </div>
          {!readOnly && (
            <div className="qed__rowtools">
              <button type="button" className="btxt" onClick={addGroup}><Plus size={14} aria-hidden="true" /> 투여군 추가</button>
              {!rec && <button type="button" className="btxt" onClick={() => { const last = t.groups[t.groups.length - 1]; if (last) setG(last.id, { rm: 5, rf: 5 }); }}><Plus size={14} aria-hidden="true" /> 회복군 칸 열기</button>}
            </div>
          )}
        </>
      )}

      <div className="qed__h2row"><h2 className="qd__h2">평가항목</h2><span>기본 {t.evals.filter((e) => e.base).length}{added ? ` · 추가 ${added}` : ""}</span></div>
      {t.evals.length ? (
        <ul className="qed__evals">
          {t.evals.map((e, k) => {
            const r = e.rateId ? t.rates.find((x) => x.id === e.rateId) : undefined;
            return (
              <li key={`${e.name}-${k}`}>
                <label>
                  <input type="checkbox" checked={e.on} disabled={readOnly} onChange={(ev) => set({ evals: t.evals.map((x, j) => (j === k ? { ...x, on: ev.target.checked } : x)) })} />
                  <span className={!e.base && e.on ? "qed__mk" : undefined}>{e.name}</span>
                </label>
                {!readOnly && r && isOwnRule(r) && <button type="button" className="btxt qed__del" aria-label={`${e.name} 규칙 삭제`} onClick={() => set(dropRule(t, r.id))}>삭제</button>}
                <small>{e.base ? (r && deductOf(r) ? (e.on ? `기본 · 빼면 - ${n(deductOf(r))}` : `제외 - ${n(deductOf(r))}`) : "기본") : e.on ? "추가" : r?.add ? `추가 시 + ${n(r.add)}` : "추가 시 금액 없음"}</small>
              </li>
            );
          })}
        </ul>
      ) : <p className="qed__muted">시험 표준에 표준가에 든 항목이 없어요.</p>}
      {!readOnly && <EvalAdder onAdd={(name) => set({ evals: [...t.evals, { name, on: true, base: true }] })} />}
      {!readOnly && (
        <RuleAdder
          canSave={!!t.catalogId && !!t.itemKey}
          onAdd={async (a) => {
            if (a.kind === "extra" && a.extra) { set({ extras: [...t.extras, a.extra] }); return null; }
            const r = a.rate!;
            if (a.toCatalog) {
              // 시험 목록의 추가 비용 단가에 더한다: 지금 저장된 단가를 읽고 끝에 붙인다 (다른 사람이 고친 단가를 덮지 않게)
              try {
                const cur = await fetch(`/api/cro/rates?itemKey=${encodeURIComponent(t.itemKey)}`).then((x) => (x.ok ? x.json() : Promise.reject(new Error("read"))));
                const res = await fetch("/api/cro/rates", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ itemKey: t.itemKey, prices: [], rates: [...((cur as { rates?: Rate[] }).rates ?? []), r] }) });
                if (!res.ok) { const j = (await res.json().catch(() => ({}))) as { error?: string }; return j.error ?? "시험 표준에 저장하지 못했어요. 이 견적에만 넣으려면 적용 범위를 바꿔 주세요."; }
              } catch {
                return "시험 표준에 저장하지 못했어요. 이 견적에만 넣으려면 적용 범위를 바꿔 주세요.";
              }
            }
            set(r.kind === "flat" ? { rates: [...t.rates, r], evals: [...t.evals, { name: r.label, on: true, base: false, rateId: r.id }] } : { rates: [...t.rates, r], qty: { ...t.qty, [r.id]: a.qty ?? 1 } });
            return null;
          }}
        />
      )}

      {qtyRates.length > 0 && (
        <>
          <div className="qed__h2row"><h2 className="qd__h2">수량 항목</h2><span>시험 표준의 추가 비용 단가</span></div>
          <ul className="qed__qty">
            {qtyRates.map((r) => (
              <li key={r.id}>
                <span>{r.shown}</span>
                <span className="qed__qtyin">
                  <input aria-label={`${r.shown} 수량`} className={`qed__nin tnum${t.qty[r.id] ? " is-ch" : ""}`} inputMode="numeric" disabled={readOnly} value={t.qty[r.id] ? String(t.qty[r.id]) : ""} placeholder="0" onChange={(e) => { const v = e.target.value.trim(); const neg = v.startsWith("-"); const num = Number(digits(v).slice(0, 3) || 0); set({ qty: { ...t.qty, [r.id]: neg ? -num : num } }); }} />
                  {r.unit}
                </span>
                <small className="tnum">{r.add ? `${n(r.add)} / ${r.unit}` : "단가 없음"}</small>
                {!readOnly && isOwnRule(r) && <button type="button" className="btxt qed__del" aria-label={`${r.shown} 규칙 삭제`} onClick={() => set(dropRule(t, r.id))}>삭제</button>}
              </li>
            ))}
          </ul>
        </>
      )}

      <div className="qed__h2row"><h2 className="qd__h2">시험 설명</h2></div>
      <textarea className="qed__desc" rows={4} aria-label="시험 설명" disabled={readOnly} value={t.description} placeholder="시험 목적과 방법을 적어요. 견적서 3부에 그대로 들어가요." onChange={(e) => set({ description: e.target.value.slice(0, 3000) })} />

      <footer className="qd__foot"><span>3부 시험 상세 설명</span><span className="qd__num">{pageNo} / {total}</span></footer>
    </section>
  );
}

/**
 * 우리 기관 견적 설계도가 이 시험에 더하자는 것 (0057). 누르면 들어가고, 넘기면 이 화면에서만 숨긴다.
 * 다른 시험을 더하는 칩은 시험 목록에 그 시험이 있어야 누를 수 있다.
 */
function BlueprintHits({ hits, onApply, onSkip, hasRow }: { hits: BpHit[]; onApply: (h: BpHit) => void; onSkip?: (h: BpHit) => void; hasRow?: (itemKey: string) => boolean }) {
  return (
    <div className="qed__bp" role="group" aria-labelledby="qed-bp-h">
      <div className="qed__bph"><h3 id="qed-bp-h">우리 기관 설계도</h3><Link href="/cro/docs/blueprint">규칙 보기</Link></div>
      <ul>
        {hits.map((h) => {
          const missing = hasRow && (h.action.type === "test" ? !hasRow(h.action.itemKey) : h.action.type === "recovery" && !hasRow(RECOVERY_KEY));
          return (
            <li key={hitKey(h)}>
              <button type="button" className="qed__bpchip" disabled={missing} onClick={() => onApply(h)}><Plus size={14} aria-hidden="true" /> {hitLabel(h.action)}</button>
              {missing ? <small>시험 표준에 없는 시험이에요</small> : h.mode === "auto" ? <small>기본 포함 규칙</small> : null}
              {onSkip && <button type="button" className="btxt" aria-label={`${hitLabel(h.action)} 넘기기`} onClick={() => onSkip(h)}>넘기기</button>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

const memYmd = (d: string | null) => (d ? d.replace(/-/g, ".") : "날짜 모름");
/** 지난 견적에서 이 시험에 더한 것을 한 줄로 */
function memAdds(t: RecTest): string {
  const out = [
    ...t.evals.map((e) => (e.amount ? `${e.name} ${n(e.amount)}원` : e.name)),
    ...t.extras.map((x) => `${x.label} ${n(x.amount)}원`),
    ...(t.recovery ? [`회복군 ${t.recovery.groups === "all" ? "모든 군" : "대조·고용량군"} 성별 ${t.recovery.perSex}마리`] : []),
  ];
  return out.length ? out.join(", ") : "더한 항목 없음";
}

/**
 * 비슷한 지난 견적 (6번, 기관 전용 AI 기억). 우리 기관 견적 기록에서만 찾는다.
 * 같은 시험 먼저, 그다음 같은 대분류에서 기간·동물·경로가 맞는 순으로 5건. 1년이 넘은 견적은 "1년 전"으로 표시한다.
 * 보기만 한다. 더하는 것은 설계도 칩이나 담당자가 직접 한다.
 */
function MemoryPanel({ mem }: { mem: TestMemory }) {
  const few = mem.records < 3;
  return (
    <div className="qed__mem" role="group" aria-labelledby="qed-mem-h">
      <div className="qed__bph"><h3 id="qed-mem-h">비슷한 지난 견적</h3><Link href="/cro/docs/blueprint">견적 이력</Link></div>
      {mem.quotes.length === 0 ? (
        <p className="qed__muted">{few ? "우리 기관 견적 기록이 3건 이상 쌓이면 여기 보여요." : "이 시험과 비슷한 지난 견적이 아직 없어요."}</p>
      ) : (
        <>
          {mem.counts.length > 0 && (
            <ul className="qed__memc" aria-label={`지난 견적 ${mem.quotes.length}건에서 더한 것`}>
              {mem.counts.map((c) => (
                <li key={`${c.kind}:${c.name}`}>
                  <span className="qed__memcn">{c.name}</span>
                  <span className="qed__memcv">{c.of}건 중 {c.used}건{c.amount ? ` · ${n(c.amount)}원` : ""}</span>
                </li>
              ))}
            </ul>
          )}
          <ul className="qed__memq" aria-label="비슷한 지난 견적">
            {mem.quotes.map((q, i) => (
              <li key={`${q.label}-${i}`}>
                <p className="qed__memqh">
                  <span className="qed__memql">{q.label}</span>
                  <span className="qed__memqd">{memYmd(q.quotedOn)}</span>
                  {q.old && <span className="qed__memold">1년 전</span>}
                </p>
                <p className="qed__memqt">{q.same === "item" ? "같은 시험" : q.test.item}{[q.test.species, q.test.route].filter(Boolean).length ? ` · ${[q.test.species, q.test.route].filter(Boolean).join(" · ")}` : ""}</p>
                <p className="qed__memqa">{memAdds(q.test)}</p>
              </li>
            ))}
          </ul>
          <p className="fld__help">우리 기관 견적 기록만 봐요. 1년이 넘은 견적은 단가가 바뀌었을 수 있어요.</p>
        </>
      )}
    </div>
  );
}

/** 효력·약동학·개별 분석 설계. 질문으로 쓰기와 같은 칸을 쓴다 (KindQ) */
const KIND_H: Record<string, string> = { pd: "효력 설계", pk: "약동학 설계", other: "검체" };
function KindEdit({ t, set, readOnly, rules }: { t: DocTest; set: (p: Partial<DocTest>) => void; readOnly: boolean; rules?: QuoteRules | null }) {
  const k = testKind(t);
  const tabs = kindTabs(k);
  const [tab, setTab] = useState<KTab>(tabs[0][0]);
  const cur = tabs.some(([x]) => x === tab) ? tab : tabs[0][0];
  const setK = (p: Partial<DocTest> | ((x: DocTest) => DocTest)) => set(typeof p === "function" ? p(t) : p);
  const rows = kindRows(t, rules) ?? [];
  const ch = rows.filter((r) => r.changed).length;
  return (
    <div className="qed__kind">
      <div className="qed__h2row"><h2 className="qd__h2">{KIND_H[k]}</h2><span>{ch ? `기관 표준과 다른 칸 ${ch}` : "기관 표준 그대로"}</span></div>
      {t.orig && <OrigBox t={t} />}
      <div className="qf__tabs" role="tablist" aria-label={KIND_H[k]}>
        {tabs.map(([key, label]) => <button key={key} type="button" role="tab" className="chip" aria-selected={cur === key} aria-pressed={cur === key} onClick={() => setTab(key)}>{label}</button>)}
      </div>
      <div className="qed__kindbody"><KindTab tab={cur} t={t} readOnly={readOnly} set={setK} /></div>
    </div>
  );
}

/** 이 견적서에서 직접 더한 규칙 (시험 목록 단가와 구분, id 앞머리). 이것만 지울 수 있다 */
const OWN_RULE = "own";
const isOwnRule = (r: Rate) => r.id.startsWith(OWN_RULE);
function dropRule(t: DocTest, id: string): Partial<DocTest> {
  const qty = { ...t.qty };
  delete qty[id];
  return { rates: t.rates.filter((r) => r.id !== id), evals: t.evals.filter((e) => e.rateId !== id), qty };
}

/**
 * 규칙 추가 (시안 v7 c-rule-new). 시험 목록의 가감 단가에 없는 변칙 조건을 금액과 함께 더하는 창.
 * 수량 항목: 단가 × 수량 (빼려면 수량 앞에 -). 평가항목 추가: 켜면 1회 더함. 금액 직접 조정: 금액 줄 하나 (빼려면 -).
 * "시험 목록 규칙에도 저장"은 수량 항목·평가항목만: 그 시험의 추가 비용 단가에 같은 규칙을 더해 다음 견적서부터 쓴다.
 */
type RuleKind = "qty" | "flat" | "extra";
const RULE_UNITS = ["군", "마리", "시점", "회", "검체", "시험"];
export type RuleAdd = { kind: RuleKind; rate?: Rate; qty?: number; extra?: { id: string; label: string; amount: number }; toCatalog: boolean };
function RuleAdder({ onAdd, canSave }: { onAdd: (r: RuleAdd) => Promise<string | null>; canSave: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [kind, setKind] = useState<RuleKind>("qty");
  const [name, setName] = useState("");
  const [unit, setUnit] = useState("군");
  const [add, setAdd] = useState("");
  const [qty, setQty] = useState("1");
  const [toCatalog, setToCatalog] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const neg = add.trim().startsWith("-");
  const won = Number(digits(add) || 0);
  const q = Number(digits(qty) || 0) * (qty.trim().startsWith("-") ? -1 : 1);
  const ok = name.trim().length > 0 && won > 0 && (kind !== "qty" || q !== 0);
  const reset = () => { setKind("qty"); setName(""); setUnit("군"); setAdd(""); setQty("1"); setToCatalog(false); setErr(""); };
  const submit = async () => {
    if (!ok || busy) return;
    const label = name.trim().slice(0, 60);
    const save = toCatalog && canSave && kind !== "extra";
    const id = uid(save ? "r" : OWN_RULE);
    const r: RuleAdd = kind === "extra"
      ? { kind, extra: { id: uid("e"), label, amount: neg ? -won : won }, toCatalog: false }
      : { kind, rate: { id, kind, label, unit: kind === "qty" ? unit : "시험", add: won, deduct: null, shown: label }, qty: kind === "qty" ? q : undefined, toCatalog: save };
    setBusy(true);
    setErr("");
    const e = await onAdd(r);
    setBusy(false);
    if (e) return setErr(e);
    ref.current?.close();
  };
  return (
    <>
      <button type="button" className="btxt qed__addline" onClick={() => { reset(); ref.current?.showModal(); }}><Plus size={14} aria-hidden="true" /> 규칙 추가</button>
      <dialog ref={ref} className="qed__dlg qed__ruledlg" aria-labelledby="qed-rule-title">
        <form method="dialog" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
          <div className="qed__dlghead">
            <h2 id="qed-rule-title">규칙 추가</h2>
            <button type="button" className="qed__x" aria-label="닫기" onClick={() => ref.current?.close()}><X size={18} /></button>
          </div>
          <div className="qed__ruleform">
            <fieldset className="qed__rf qed__rf--full">
              <legend>종류</legend>
              <div className="chips">
                {([["qty", "수량 항목"], ["flat", "평가항목 추가"], ["extra", "금액 직접 조정"]] as const).map(([k, l]) => (
                  <label key={k} className="chip" data-on={kind === k ? "1" : "0"}><input type="radio" name="qed-rule-kind" className="sr-only" checked={kind === k} onChange={() => setKind(k)} />{l}</label>
                ))}
              </div>
            </fieldset>
            <label className="qed__rf">항목 이름
              <input className="inp" value={name} maxLength={60} placeholder={kind === "extra" ? "예: 시험물질 분석 별도" : kind === "flat" ? "예: 안과 검사" : "예: 조직병리 범위 확대"} onChange={(e) => setName(e.target.value)} />
            </label>
            {kind === "qty" && (
              <label className="qed__rf">단위
                <select className="inp" value={unit} onChange={(e) => setUnit(e.target.value)}>{RULE_UNITS.map((u) => <option key={u}>{u}</option>)}</select>
              </label>
            )}
            <label className="qed__rf">{kind === "qty" ? "단가 (원)" : "금액 (원)"}
              <input className="inp tnum" inputMode="numeric" value={add ? `${kind === "extra" && neg ? "-" : ""}${n(won)}` : ""} placeholder={kind === "extra" ? "빼려면 앞에 -" : "0"} onChange={(e) => setAdd(e.target.value.slice(0, 16))} />
            </label>
            {kind === "qty" && (
              <label className="qed__rf">수량
                <input className="inp tnum" inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value.replace(/[^\d-]/g, "").slice(0, 5))} />
              </label>
            )}
            {kind !== "extra" && canSave && (
              <fieldset className="qed__rf qed__rf--full">
                <legend>적용 범위</legend>
                <div className="chips">
                  <label className="chip" data-on={!toCatalog ? "1" : "0"}><input type="radio" name="qed-rule-scope" className="sr-only" checked={!toCatalog} onChange={() => setToCatalog(false)} />이 견적만</label>
                  <label className="chip" data-on={toCatalog ? "1" : "0"}><input type="radio" name="qed-rule-scope" className="sr-only" checked={toCatalog} onChange={() => setToCatalog(true)} />시험 표준 규칙에도 저장</label>
                </div>
              </fieldset>
            )}
            {err && <p className="fld__err qed__rf--full" role="alert">{err}</p>}
          </div>
          <div className="qed__dlgfoot">
            <button type="button" className="b2" onClick={() => ref.current?.close()}>취소</button>
            <button type="submit" className="b1" disabled={!ok || busy}>{busy ? "추가하는 중" : "추가"}</button>
          </div>
        </form>
      </dialog>
    </>
  );
}

function EvalAdder({ onAdd }: { onAdd: (name: string) => void }) {
  const [v, setV] = useState("");
  const add = () => { const s = v.trim().slice(0, 80); if (s) { onAdd(s); setV(""); } };
  return (
    <div className="qed__evaladd">
      <input aria-label="평가항목 이름" className="qed__in" value={v} placeholder="평가항목 직접 추가 (금액 없음)" onChange={(e) => setV(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }} />
      <button type="button" className="btxt" onClick={add} disabled={!v.trim()}>추가</button>
    </div>
  );
}

/**
 * 이 견적서가 쓰는 계산 규칙 (0055). 견적서는 만들 때의 사본을 쓰고, 기관 규칙이 바뀌었으면 바꿀지 고르게 한다.
 * 바꾸는 것은 이 견적서 금액만이다
 */
function RulesNote({ data, org, readOnly, onApply }: { data: DocData; org?: QuoteRules; readOnly: boolean; onApply: (r: QuoteRules | null) => void }) {
  const mine = data.rules && !isEmptyRules(data.rules) ? data.rules : null;
  const theirs = org && !isEmptyRules(org) ? org : null;
  const differs = JSON.stringify(mine) !== JSON.stringify(theirs);
  if (!mine && !theirs) return null;
  return (
    <p className="qed__muted qed__rules">
      {mine ? "이 견적서는 만들 때의 기관 계산 규칙으로 금액을 내요." : "이 견적서는 계산 규칙 없이 금액을 내요."}
      {" "}<Link href="/cro/docs/style#rules">기관 계산 규칙</Link>
      {differs && !readOnly && <> · <button type="button" className="btxt" onClick={() => onApply(theirs)}>지금 기관 규칙으로 다시 계산</button></>}
    </p>
  );
}

function TestLedger({ t, set, readOnly, rules }: { t: DocTest; set: (p: Partial<DocTest>) => void; readOnly: boolean; rules?: QuoteRules | null }) {
  const c = testLines(t, rules);
  // 조정률·시험별 절사는 의뢰자 견적서에서 표준가에 녹아 보인다. 여기(기관 화면)에서는 따로 보여 준다 (0055)
  const stdShown = c.base - (c.adjust?.amount ?? 0) - (c.rounded ?? 0);
  const kindPriced = testKind(t) !== "tox" && !!t.kd;
  const manualPrice = !t.catalogId && !kindPriced;
  return (
    <section className="qed__sec">
      <div className="qed__sech"><h2 className="qed__h qed__h--lg">이 시험 금액</h2>{t.itemKey && <Link href={`/cro/catalog?item=${encodeURIComponent(t.itemKey)}`}>추가 비용 단가</Link>}</div>
      <p className="qed__muted">표준가에 달라진 곳의 추가 비용만 더해요</p>
      <ul className="qed__ledgerrows">
        <li>
          <div><span>표준가</span>{!kindPriced && (manualPrice || t.std.price == null) ? <input aria-label="표준가" className="qed__num" inputMode="numeric" disabled={readOnly} value={t.std.price ? n(t.std.price) : ""} placeholder="금액 입력" onChange={(e) => set({ std: { ...t.std, price: e.target.value ? Number(digits(e.target.value)) : null } })} /> : <b className="tnum">{n(stdShown)}</b>}</div>
          <small>{[t.subtitle, t.std.summary].filter(Boolean).join(" · ") || (manualPrice ? "시험 표준에 없는 시험이에요" : "")}</small>
          {kindPriced && c.base === 0 && <small className="qed__warn">기관 표준 금액이 비어 있어요. 왼쪽 설계의 금액 칸에 넣거나 시험 표준에서 정해요.</small>}
          {!kindPriced && !manualPrice && t.std.price == null && <small className="qed__warn">시험 표준에 {t.std.choices ? `${[t.cond.species, t.cond.route].filter(Boolean).join(" · ")} 조건의` : "이 조건의"} 표준가가 없어요. <Link href={`/cro/catalog?item=${encodeURIComponent(t.itemKey)}`}>표준가 정하기</Link></small>}
        </li>
        {c.lines.filter((l) => l.kind !== "extra").map((l, k) => (
          <li key={k}><div><span>{l.label}</span><b className="tnum">{signed(l.amount)}</b></div><small className="tnum">{l.formula}</small>{l.amount === 0 && <small className="qed__warn">단가가 비어 있어 금액이 0원이에요.</small>}</li>
        ))}
        {t.extras.map((x) => (
          <li key={x.id} className="qed__extra">
            <div>
              <input aria-label="직접 입력 항목 이름" className="qed__in" value={x.label} disabled={readOnly} placeholder="항목 이름" onChange={(e) => set({ extras: t.extras.map((y) => (y.id === x.id ? { ...y, label: e.target.value.slice(0, 80) } : y)) })} />
              <input aria-label="직접 입력 금액" className="qed__num" inputMode="numeric" disabled={readOnly} value={x.amount ? (x.amount < 0 ? `-${n(-x.amount)}` : n(x.amount)) : ""} placeholder="0" onChange={(e) => { const neg = e.target.value.trim().startsWith("-"); const v = Number(digits(e.target.value) || 0); set({ extras: t.extras.map((y) => (y.id === x.id ? { ...y, amount: neg ? -v : v } : y)) }); }} />
              {!readOnly && <button type="button" className="qed__x" aria-label="항목 빼기" onClick={() => set({ extras: t.extras.filter((y) => y.id !== x.id) })}><X size={14} /></button>}
            </div>
            <small>직접 입력 · 빼려면 앞에 - 를 붙여요</small>
          </li>
        ))}
        {c.adjust && (
          <li className="qed__ruleline">
            <div><span>조정률 {c.adjust.pct > 0 ? "+" : ""}{c.adjust.pct}%</span><b className="tnum">{signed(c.adjust.amount)}</b></div>
            <small>기관 계산 규칙이에요. 의뢰자 견적서에는 줄 없이 표준가에 포함돼 보여요</small>
          </li>
        )}
        {c.rounded ? (
          <li className="qed__ruleline">
            <div><span>단수 정리</span><b className="tnum">{signed(c.rounded)}</b></div>
            <small>기관 계산 규칙의 시험별 절사예요</small>
          </li>
        ) : null}
      </ul>
      {!readOnly && <button type="button" className="btxt qed__addline" onClick={() => set({ extras: [...t.extras, { id: uid("e"), label: "", amount: 0 }] })}><Plus size={14} aria-hidden="true" /> 금액 줄 직접 추가</button>}
      <div className="qed__testtotal"><span>이 시험 합계</span><b className="tnum">{n(c.total)}</b></div>
      <div className="qed__weeks">
        <label htmlFor={`w-${t.uid}`}>착수부터 이 시험이 끝날 때까지</label>
        <span><input id={`w-${t.uid}`} className="qed__nin tnum" inputMode="numeric" disabled={readOnly} value={t.weeks ?? ""} onChange={(e) => set({ weeks: e.target.value ? Math.min(520, Number(digits(e.target.value)) || 1) : null })} />주</span>
      </div>
    </section>
  );
}

function ScheduleEdit({ data, setTest, head, style, total, readOnly }: { data: DocData; setTest: (u: string, p: Partial<DocTest>) => void; head: DocHead; style: QuoteStyle; total: number; readOnly: boolean }) {
  const setP = (t: DocTest, id: string, p: Partial<Phase>) => setTest(t.uid, { phases: t.phases.map((x) => (x.id === id ? { ...x, ...p } : x)) });
  return (
    <>
      <section className="qd qd--edit" style={brandVars(style)}>
        <PageHead head={head} style={style} />
        <h1 className="qd__h1">시험 수행 일정표</h1>
        <p className="qd__lead">시험물질 입고 주를 1주로 계산해요.</p>
        {data.tests.map((t) => (
          <div key={t.uid} className="qed__sched">
            <div className="qed__h2row">
              <h2 className="qd__h2">{t.title}</h2>
              <span className="qed__start">시작 <input aria-label={`${t.title} 시작 주`} className="qed__nin tnum" inputMode="numeric" disabled={readOnly} value={t.startWeek + 1} onChange={(e) => setTest(t.uid, { startWeek: Math.max(0, Math.min(519, (Number(digits(e.target.value)) || 1) - 1)) })} />주</span>
            </div>
            <div className="qed__tblwrap">
              <table className="qed__phases">
                <thead><tr><th>단계</th><th>종류</th><th className="r">시작</th><th className="r">기간</th><th /></tr></thead>
                <tbody>
                  {t.phases.map((p) => (
                    <tr key={p.id}>
                      <td><input aria-label="단계 이름" className="qed__in" value={p.name} disabled={readOnly} onChange={(e) => setP(t, p.id, { name: e.target.value.slice(0, 60) })} /></td>
                      <td>
                        <select aria-label="단계 종류" className="qed__sel" value={p.kind} disabled={readOnly} onChange={(e) => setP(t, p.id, { kind: e.target.value as PhaseKind })}>
                          {(Object.keys(PHASE_LABEL) as PhaseKind[]).map((k) => <option key={k} value={k}>{PHASE_LABEL[k]}</option>)}
                        </select>
                      </td>
                      <td className="r"><input aria-label="시작 주" className="qed__nin tnum" inputMode="numeric" disabled={readOnly} value={p.start + 1} onChange={(e) => setP(t, p.id, { start: Math.max(0, (Number(digits(e.target.value)) || 1) - 1) })} />주</td>
                      <td className="r">{p.kind === "point" ? "-" : <><input aria-label="기간" className="qed__nin tnum" inputMode="numeric" disabled={readOnly} value={p.weeks} onChange={(e) => setP(t, p.id, { weeks: Math.max(1, Math.min(520, Number(digits(e.target.value)) || 1)) })} />주</>}</td>
                      <td>{!readOnly && t.phases.length > 1 && <button type="button" className="qed__x" aria-label={`${p.name} 빼기`} onClick={() => setTest(t.uid, { phases: t.phases.filter((x) => x.id !== p.id) })}><X size={14} /></button>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!readOnly && <button type="button" className="btxt" onClick={() => { const last = t.phases[t.phases.length - 1]; setTest(t.uid, { phases: [...t.phases, { id: uid("p"), name: "새 단계", start: last ? last.start + (last.kind === "point" ? 1 : last.weeks) : 0, weeks: 1, kind: "report" }] }); }}><Plus size={14} aria-hidden="true" /> 단계 추가</button>}
          </div>
        ))}
        {!data.tests.length && <p className="qed__muted">아직 시험이 없어요.</p>}
      </section>
      <p className="qed__under">PDF에서는 이렇게 보여요</p>
      <SchedulePage head={head} data={data} style={style} i={3 + data.tests.length} total={total} />
    </>
  );
}

/** 단추 요청 비교표에 들어가는 값 (회신 보내기에서 채운다) */
function ClientView({ data, rfqNo }: { data: DocData; rfqNo: string }) {
  const t = docTotals(data);
  return (
    <div className="qed__client">
      <h2 className="qed__h qed__h--lg">의뢰자가 비교표에서 보는 값</h2>
      <p className="qed__muted">단추 요청 {rfqNo}의 회신 화면에 시험별 금액과 기간을 채워요.</p>
      <table className="tbl qed__ctbl">
        <thead><tr><th>시험</th><th>조건</th><th className="r">기간</th><th className="r">금액</th></tr></thead>
        <tbody>
          {data.tests.map((x) => {
            const c = testLines(x, data.rules);
            return <tr key={x.uid}><td><b>{x.title}</b>{x.rfqSeq == null && !x.partOf && <small className="qed__warn"> 요청에 없는 시험이라 비교표에는 들어가지 않아요</small>}</td><td>{condLine(x)}</td><td className="r tnum">{x.weeks ? `${x.weeks}주` : "-"}</td><td className="r tnum">{n(c.total)}</td></tr>;
          })}
        </tbody>
        <tfoot><tr><td colSpan={3}>공급가액</td><td className="r tnum">{n(t.supply)}</td></tr></tfoot>
      </table>
      <p className="qed__muted">견적서 PDF는 회신 화면에서 첨부해요. 할인은 시험별 금액에 나눠 넣지 않으니, 할인이 있으면 회신의 전달 사항에 적어 주세요.</p>
    </div>
  );
}

function DocMenu({ id, onDone }: { id: string; onDone: (href: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const confirm = useConfirm();
  const toast = useToast();
  // 지운 견적서는 30일 보관 (0053). 토스트의 실행 취소나 견적서 목록의 "지운 견적서"에서 되살린다
  const undo = async () => {
    const r = await fetch(`/api/cro/docs/${id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "restore" }) }).catch(() => null);
    const d = (await r?.json().catch(() => ({}))) as { error?: string } | undefined;
    if (!r?.ok) return toast(d?.error || "견적서를 되살리지 못했어요. 견적서 목록의 지운 견적서에서 다시 시도해 주세요.", { tone: "error" });
    toast("견적서를 되살렸어요");
    onDone(`/cro/docs/${id}`);
  };
  const act = async (action: "copy" | "delete") => {
    if (action === "delete" && !(await confirm({ title: "이 견적서를 삭제할까요?", body: "삭제한 견적서는 30일 동안 되살릴 수 있습니다.", confirmLabel: "삭제", danger: true }))) return;
    setBusy(true); setErr("");
    const r = await fetch(`/api/cro/docs/${id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "copy" }) }).catch(() => null);
    const d = (await r?.json().catch(() => ({}))) as { id?: string; error?: string } | undefined;
    setBusy(false);
    if (!r?.ok) return setErr(d?.error || "처리하지 못했어요.");
    if (action === "delete") toast("견적서를 삭제했어요", { undo: () => void undo() });
    onDone(action === "copy" && d?.id ? `/cro/docs/${d.id}` : "/cro/docs");
  };
  return (
    <div className="qed__menu">
      <button type="button" className="btxt" disabled={busy} onClick={() => act("copy")}>복제</button>
      <button type="button" className="btxt" disabled={busy} onClick={() => act("delete")}>삭제</button>
      {err && <span role="alert" className="qed__warn">{err}</span>}
    </div>
  );
}

/** 시험 추가: 카탈로그 조건 목록에서 고르거나, 카탈로그에 없는 시험을 직접 적는다 */
export function TestPicker({ catalog, rates, onAdd, onClose }: { catalog: CatalogRow[]; rates: Record<string, Rate[]>; onAdd: (t: DocTest) => void; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [q, setQ] = useState("");
  useEffect(() => { ref.current?.showModal(); }, []);
  const rows = catalog.filter((c) => c.available && (!q || `${c.category} ${c.item} ${c.species.join(" ")} ${(c.routes ?? []).join(" ") || (c.route ?? "")} ${c.dosing ?? ""}`.toLowerCase().includes(q.toLowerCase())));
  const byItem = new Map<string, CatalogRow[]>();
  for (const r of rows) byItem.set(r.item_key, [...(byItem.get(r.item_key) ?? []), r]);
  return (
    <dialog ref={ref} className="qed__dlg" onClose={onClose} aria-labelledby="qed-pick-title">
      <div className="qed__dlghead">
        <h2 id="qed-pick-title">시험 추가</h2>
        <button type="button" className="qed__x" aria-label="닫기" onClick={() => ref.current?.close()}><X size={18} /></button>
      </div>
      <input className="inp" type="search" aria-label="시험 찾기" placeholder="시험 이름, 동물종, 투여경로로 찾기" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="qed__dlglist">
        {[...byItem.entries()].map(([key, list]) => (
          <div key={key} className="qed__dlgitem">
            <p><b>{list[0].item}</b><span>{list[0].category}</span></p>
            {list.map((c) => (
              <button key={c.id} type="button" onClick={() => onAdd(testFromCatalog(c, rates[c.item_key] ?? []))}>
                <span>{[c.species.join("·"), (c.routes?.length ? c.routes.join("·") : c.route), c.dosing, c.method].filter(Boolean).join(" · ") || "조건 미입력"}</span>
                <b className="tnum">{c.std_price != null ? `${n(c.std_price)}원` : "표준가 없음"}</b>
              </button>
            ))}
          </div>
        ))}
        {!byItem.size && <p className="qed__muted">{catalog.length ? "찾는 시험이 없어요." : "시험 표준에 담은 시험이 없어요."}</p>}
      </div>
      <div className="qed__dlgfoot">
        <Link href="/cro/catalog" className="btxt">시험 표준 열기</Link>
        <button type="button" className="b2 bsm" onClick={() => onAdd(blankTest())}>목록에 없는 시험 직접 추가</button>
      </div>
    </dialog>
  );
}
