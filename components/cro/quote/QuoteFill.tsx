"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { saveStatus } from "@/lib/cro-due";
import { OfflineBan, useOnline } from "@/components/cro/leave-guard";
import { PayScheduleField } from "@/components/cro/PayScheduleField";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, Plus, X } from "@phosphor-icons/react";
import {
  docStyle,
  addDays, blankTest, docTitle, docTotals, kindRows, mainAnimals, recoveryAnimals, scheduleWeeks, switchCond, testFromCatalog, testKind, testLines, uid,
  type DocData, type DocGroup, type DocHead, type DocTest, type QuoteStyle, type Rate,
} from "@/lib/quote-doc";
import type { CatalogRow } from "@/lib/catalog";
import { kindOfCategory, type Kind } from "@/lib/kind-design";
import { KINDS } from "@/lib/study-kinds";
import { Cover, DetailPage, DocPages, QuotePage, pageCount } from "./DocPages";
import { PdReflect } from "./PdReflect";
import type { PriceItem } from "@/lib/price-book";
import { KindPriceQ, KindTab, OrigBox, Stepper, kdForCatalog, kindTabs, needsPrice, type KTab } from "./KindQ";

/**
 * 견적서 질문 화면 (2026-11-07 시안 승인). 질문 하나씩 답하면 견적서가 채워진다.
 * 의뢰자 → 시험 → 금액(표준가 없는 시험만) → 바꿀 곳 → 바꾸기(고른 시험마다) → 거래 조건 → 확인.
 * PC는 왼쪽 질문 · 오른쪽 A4 미리보기, 960px 아래는 한 화면에 질문 하나와 아래 고정 버튼.
 * 저장은 문서 편집 화면과 같은 PUT /api/cro/docs/[id] (800ms 뒤 자동 저장).
 * head 가 없으면 아직 만들지 않은 새 견적서: 시험까지 고른 뒤 만들고 이 화면으로 다시 온다.
 */

type StepId = "kind" | "client" | "tests" | "price" | "change" | "detail" | "terms" | "review";
const ORDER: StepId[] = ["kind", "client", "tests", "price", "change", "detail", "terms", "review"];
const BAR: Record<StepId, number> = { kind: 1, client: 1, tests: 2, price: 3, change: 4, detail: 4, terms: 5, review: 6 };
const KIND_ORDER: Kind[] = ["tox", "pd", "pk", "other"];
/** 갈래 고르기 줄의 설명: 견적서에서 무엇이 달라지는지 */
const KIND_STRUCT: Record<Kind, string> = {
  tox: "군 구성 · 회복군 · 동물종별 표준가",
  pd: "질환 모델 · 군 구성 · 주 단위 일정 · 비용 다섯 칸",
  pk: "시험 종류 · 채혈 시점 · 검체 · 분석법 · 파라미터",
  other: "검체 수 × 검체당 단가",
};

const n = (v: number) => v.toLocaleString("ko-KR");
const digits = (s: string, max = 12) => s.replace(/[^\d]/g, "").slice(0, max);
const today = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);

type Props = {
  head: DocHead | null;
  initial: DocData | null;
  style: QuoteStyle;
  catalog: CatalogRow[];
  rates: Record<string, Rate[]>;
  replyHref: string | null;
  start?: string;
  readOnly?: boolean;
  /** 고객사 화면에서 "견적서 만들기"로 왔을 때 (0038): 의뢰자 칸을 채우고 만든 견적서를 그 고객사·담당자에 묶는다 */
  crm?: { companyId: string | null; contactId: string | null; client: string; dealId?: string | null } | null;
  /** 기관 단가표 (0047). 효력 모델 표준에 사용량 규칙이 있으면 바꾸기 단계가 요청 반영 화면이 된다 */
  book?: { items: PriceItem[]; marginPct: number } | null;
};

export function QuoteFill({ head: head0, initial, style, catalog, rates, replyHref, start, readOnly = false, crm = null, book = null }: Props) {
  const router = useRouter();
  const isNew = !head0;
  const blankHead: DocHead = { id: "", docNo: "새 견적서", title: "견적서", client: crm?.client ?? "", substance: "", issuedOn: today(), validUntil: null, inviteId: null, rfqNo: null, memo: "", updatedAt: "" };
  const [head, setHead] = useState<DocHead>(head0 ?? blankHead);
  const [data, setData] = useState<DocData>(initial ?? { tests: [], visible: { perTest: true, adjust: true, formula: false, guide: true }, discount: 0, terms: style.terms, glp: "", ...(style.rules ? { rules: style.rules } : {}) });
  const first: StepId = ORDER.includes(start as StepId) ? (start as StepId) : head0?.rfqNo ? "tests" : isNew ? "kind" : "client";
  const [step, setStep] = useState<StepId>(first);
  // 새 견적서는 갈래부터 고른다. 시험 고르기가 그 갈래의 시험만 보여 준다
  const [kind, setKind] = useState<Kind | null>(() => (initial?.tests[0] ? testKind(initial.tests[0]) : null));
  // ?step=detail 로 바로 열면 첫 시험을, 받은 요청에서 만든 견적서는 원안이 있는 효력·약동학·개별 분석 시험을 바꿀 시험으로 잡는다
  const [changeIds, setChangeIds] = useState<string[]>(() => (first === "detail" && initial?.tests[0] ? [initial.tests[0].uid] : (initial?.tests ?? []).filter((t) => t.orig && testKind(t) !== "tox").map((t) => t.uid)));
  const [at, setAt] = useState(0);
  const [saveToList, setSaveToList] = useState<Record<string, boolean>>({});
  const [saved, setSaved] = useState<"saved" | "saving" | "failed">("saved");
  // 이 화면에서 마지막으로 저장한 시각 (제목 줄 "저장됨 14:02")
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [peek, setPeek] = useState(false);
  const [pv, setPv] = useState(false);
  const timer = useRef<number>(0);
  const abort = useRef<AbortController | null>(null);
  const rev = useRef(0);
  const bodyRef = useRef<HTMLDivElement>(null);

  const totals = useMemo(() => docTotals(data), [data]);
  const noPrice = data.tests.filter((t) => needsPrice(t, testKind(t)));
  const changing = changeIds.map((u) => data.tests.find((t) => t.uid === u)).filter((t): t is DocTest => !!t);
  const cur = changing[Math.min(at, changing.length - 1)];

  /* ── 저장 ── */
  const queue = (h: DocHead, d: DocData) => {
    if (readOnly || !h.id) return;
    const mine = ++rev.current;
    setSaved("saving");
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(async () => {
      abort.current?.abort();
      const ac = new AbortController();
      abort.current = ac;
      const ok = await fetch(`/api/cro/docs/${h.id}`, {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ client: h.client, substance: h.substance, issuedOn: h.issuedOn, validUntil: h.validUntil, memo: h.memo, data: d }),
        signal: ac.signal,
      }).then((r) => r.ok).catch(() => (ac.signal.aborted ? null : false));
      if (ok === null || mine !== rev.current) return;
      setSaved(ok ? "saved" : "failed");
      if (ok) setSavedAt(Date.now());
    }, 800);
  };
  useEffect(() => () => { window.clearTimeout(timer.current); abort.current?.abort(); }, []);
  useEffect(() => {
    if (saved === "saved") return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [saved]);
  // 닫기(X): 저장 중·저장 실패이거나 아직 만들지 않은 새 견적서에 고른 것이 있으면 먼저 묻는다 (시안 c-doc-pd 나가기 확인)
  const confirm = useConfirm();
  const unsaved = !readOnly && (saved !== "saved" || (!head.id && (kind !== null || data.tests.length > 0 || head.client !== (crm?.client ?? ""))));
  const leave = async (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (!unsaved || e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    const href = e.currentTarget.getAttribute("href");
    const body = saved === "failed" ? "마지막 변경을 저장하지 못했습니다. 나가면 그 내용은 사라집니다."
      : saved === "saving" ? "저장하는 중입니다. 지금 나가면 마지막 변경이 사라질 수 있습니다."
      : "아직 견적서를 만들지 않아 고른 내용은 사라집니다.";
    if (href && (await confirm({ title: "작성 중인 견적서에서 나갈까요?", body, confirmLabel: "나가기", cancelLabel: "계속 작성" }))) router.push(href);
  };
  // 연결 끊김 띠 (시안 c-doc-pd · c-doc-tox, 견적서 편집 c-doc 과 같은 문구)
  const online = useOnline();
  const offBan = !readOnly && (saved === "failed" || !online) ? <OfflineBan savedAt={savedAt} onRetry={() => queue(head, data)} /> : null;
  // 질문이 바뀌면 맨 위부터 보이게
  useEffect(() => { bodyRef.current?.scrollTo({ top: 0 }); }, [step, at]);

  const setDoc = (p: Partial<DocData>) => { const next = { ...data, ...p }; const h = { ...head, title: docTitle(next) }; setData(next); setHead(h); queue(h, next); };
  const setH = (p: Partial<DocHead>) => { const h = { ...head, ...p }; setHead(h); queue(h, data); };
  const setTest = (u: string, p: Partial<DocTest> | ((t: DocTest) => DocTest)) => setDoc({ tests: data.tests.map((t) => (t.uid === u ? (typeof p === "function" ? p(t) : { ...t, ...p }) : t)) });

  /* ── 이동 ── */
  const go = (s: StepId) => { setErr(""); setPeek(false); setStep(s); };
  const next = async () => {
    setErr("");
    if (step === "kind") return go("client");
    if (step === "client") return go("tests");
    if (step === "tests") {
      if (isNew) return create();
      return go(noPrice.length ? "price" : "change");
    }
    if (step === "price") { await savePrices(); return go("change"); }
    if (step === "change") { setAt(0); return go(changing.length ? "detail" : "terms"); }
    if (step === "detail") { if (at < changing.length - 1) { setAt(at + 1); return; } return go("terms"); }
    if (step === "terms") return go("review");
  };
  const back = () => {
    setErr("");
    if (step === "detail" && at > 0) { setAt(at - 1); return; }
    if (step === "terms") return go(changing.length ? "detail" : "change");
    if (step === "change") return go(noPrice.length ? "price" : "tests");
    const i = ORDER.indexOf(step);
    if (i > 0) go(ORDER[i - 1]);
  };

  /** 새 견적서: 시험까지 고르면 만든다. 만든 뒤 같은 질문 화면의 다음 단계로 */
  const create = async () => {
    setBusy(true);
    const ids = data.tests.map((t) => t.catalogId).filter((x): x is string => !!x);
    const manual = data.tests.filter((t) => !t.catalogId).map((t) => t.title);
    const r = await fetch("/api/cro/docs", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ catalogIds: ids, manual, kind: kind ?? "tox", client: head.client, substance: head.substance, companyId: crm?.companyId, contactId: crm?.contactId, dealId: crm?.dealId }) }).catch(() => null);
    const d = (await r?.json().catch(() => ({}))) as { id?: string; error?: string } | undefined;
    if (!r?.ok || !d?.id) { setBusy(false); setErr(d?.error || "견적서를 만들지 못했어요. 네트워크를 확인하고 다시 시도해 주세요."); return; }
    const nextStep = data.tests.some((t) => needsPrice(t, testKind(t))) ? "price" : "change";
    router.replace(`/cro/docs/${d.id}/fill?step=${nextStep}`);
  };

  /** 금액 단계: "시험 목록에도 저장"을 켠 시험의 표준가를 시험 목록에 적는다 */
  const savePrices = async () => {
    const list = data.tests.filter((t) => t.catalogId && !needsPrice(t, testKind(t)) && canSave(t) && saveToList[t.uid] !== false && t.uid in saveToList);
    for (const t of list) {
      const kd = kdForCatalog(t, testKind(t));
      await fetch("/api/cro/rates", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ itemKey: t.itemKey, prices: [{ id: t.catalogId, std_price: t.std.price, ...(kd ? { kd } : {}) }] }) }).catch(() => null);
    }
  };

  /* ── 효력 요청 반영 (0047): 모델 표준에 사용량 규칙이 있는 효력 시험은 넓은 한 화면으로 ── */
  if (step === "detail" && cur && testKind(cur) === "pd" && cur.kd?.pd && cur.std.kd?.pd?.uses?.length && (cur.prices || book)) {
    const last = at >= changing.length - 1;
    return (
      <div className="qf">
        <header className="qf__top">
          <Link className="qf__x" href="/cro/docs" aria-label="닫기" onClick={leave}><X size={20} aria-hidden="true" /></Link>
          <span className="qf__t">{head.title}</span>
          <span role="status" className="qf__sv" data-s={saved}>{readOnly ? "읽기 전용" : saveStatus(saved, savedAt)}</span>
          <span className="qf__sp" />
          {head.id && <Link className="qf__lk qf__pc" href={`/cro/docs/${head.id}`}>문서에서 고치기</Link>}
          <button type="button" className="b2 bsm" onClick={back}>이전</button>
        </header>
        {offBan}
        <div className="qf__wide">
          <PdReflect key={cur.uid} head={head} t={cur} book={book} readOnly={readOnly} set={(p) => setTest(cur.uid, p)} onNext={() => void next()} onPreview={() => setPv(true)} nextLabel={last ? "견적서 만들기" : "다음 시험"} />
        </div>
        {pv && (
          <div className="qf__pv" role="dialog" aria-modal="true" aria-label="견적서 미리보기" onKeyDown={(e) => { if (e.key === "Escape") setPv(false); }}>
            <div className="qf__pvbar">
              <b>견적서 미리보기</b>
              <button type="button" className="b2 bsm" autoFocus onClick={() => setPv(false)}>닫기</button>
            </div>
            <div className="qf__pvbody"><Paper><DocPages head={head} data={data} style={style} /></Paper></div>
          </div>
        )}
      </div>
    );
  }

  /* ── 질문 ── */
  let h = "", lead = "", body: React.ReactNode = null, nextLabel = "다음", alt: React.ReactNode = null, cost: React.ReactNode = null;
  let canNext = !readOnly;

  if (step === "kind") {
    h = "어떤 견적서인가요?";
    lead = "갈래에 따라 견적서의 칸과 금액 계산이 달라져요.";
    const count = (k: Kind) => catalog.filter((c) => kindOfCategory(c.category) === k).length;
    body = (
      <div className="qf__kinds" role="radiogroup" aria-label="견적서 갈래">
        {KIND_ORDER.map((k) => (
          <button key={k} type="button" role="radio" aria-checked={kind === k} className="qf__kind" disabled={readOnly} onClick={() => setKind(k)}>
            <span className="qf__ktag">{KINDS[k].tag}</span>
            <span className="qf__pt">
              <b>{KINDS[k].name}</b>
              <span className="qf__sub">{KIND_STRUCT[k]}</span>
            </span>
            <span className="qf__help tnum">{count(k) ? `시험 ${count(k)}개` : "목록 비어 있음"}</span>
          </button>
        ))}
      </div>
    );
    nextLabel = kind ? `${KINDS[kind].name}으로 시작` : "갈래를 골라 주세요";
    canNext = canNext && !!kind;
  }

  if (step === "client") {
    h = "누구에게 보내는 견적서인가요?";
    lead = head.rfqNo ? "받은 요청에서 만든 견적서라 채워져 있어요." : "견적서 표지에 들어가요.";
    body = (
      <>
        <div className="qf__q">
          <label className="qf__lab" htmlFor="qf-client">의뢰자</label>
          <input id="qf-client" className="inp" value={head.client} maxLength={200} placeholder="회사명" disabled={readOnly} onChange={(e) => setH({ client: e.target.value })} />
        </div>
        <div className="qf__q">
          <label className="qf__lab" htmlFor="qf-sub">시험물질 <span className="qf__opt">선택</span></label>
          <input id="qf-sub" className="inp" value={head.substance} maxLength={200} placeholder="예: 물질 코드" disabled={readOnly} onChange={(e) => setH({ substance: e.target.value })} />
          <span className="qf__help">이름을 밝히기 어려우면 코드명으로 적어요.</span>
        </div>
      </>
    );
    canNext = canNext && !!head.client.trim();
  }

  if (step === "tests") {
    h = "어떤 시험을 넣을까요?";
    lead = "시험 목록에 적어 둔 조건과 표준가로 채워져요.";
    body = <TestsQ catalog={isNew && kind ? catalog.filter((c) => kindOfCategory(c.category) === kind) : catalog} kind={isNew ? kind ?? "tox" : "tox"} rates={rates} tests={data.tests} readOnly={readOnly} onChange={(tests) => setDoc({ tests })} />;
    if (isNew && kind) lead = `시험 목록의 ${KINDS[kind].name} 시험이에요. 적어 둔 설계와 금액으로 채워져요.`;
    nextLabel = data.tests.length ? `${data.tests.length}개 넣기` : "시험을 골라 주세요";
    canNext = canNext && data.tests.length > 0 && !busy;
    if (busy) nextLabel = "만드는 중…";
  }

  if (step === "price") {
    // 적는 동안 줄이 사라지지 않게, 이 단계에서 금액을 적은 시험도 함께 둔다
    const list = data.tests.filter((t) => needsPrice(t, testKind(t)) || (saveToList[t.uid] !== undefined));
    h = list.length ? `기준 금액이 없는 시험이 ${list.length}개 있어요` : "모든 시험에 금액이 있어요";
    lead = "이 견적서에 쓸 금액을 적어 주세요. 시험 목록에도 저장하면 다음 견적서부터 바로 채워져요.";
    body = (
      <div className="qf__list">
        {list.map((t) => testKind(t) !== "tox" ? (
          <div key={t.uid} className="qf__kprice">
            <div className="qf__khd">
              <b>{t.title}</b>
              <span className="qf__sub">{KINDS[testKind(t)].name}{t.subtitle ? ` · ${t.subtitle}` : ""}</span>
              {t.catalogId && (
                <label className="qf__save">
                  <input type="checkbox" checked={saveToList[t.uid] !== false} disabled={readOnly} onChange={(e) => setSaveToList((s) => ({ ...s, [t.uid]: e.target.checked }))} />
                  시험 목록 기준 금액으로도 저장
                </label>
              )}
            </div>
            <KindPriceQ t={t} k={testKind(t)} readOnly={readOnly} set={(p) => { setSaveToList((s) => (t.uid in s ? s : { ...s, [t.uid]: true })); setTest(t.uid, p); }} />
          </div>
        ) : (
          <div key={t.uid} className="qf__mrow">
            <div>
              <b>{t.title}</b>
              <span className="qf__sub">{t.subtitle || "조건 미입력"}</span>
              {t.catalogId && canSave(t) && (
                <label className="qf__save">
                  <input type="checkbox" checked={saveToList[t.uid] !== false} disabled={readOnly} onChange={(e) => setSaveToList((s) => ({ ...s, [t.uid]: e.target.checked }))} />
                  시험 목록 표준가로도 저장
                </label>
              )}
            </div>
            <div className="numin qf__money">
              <input type="text" inputMode="numeric" aria-label={`${t.title} 금액`} placeholder="금액" disabled={readOnly} value={t.std.price != null ? n(t.std.price) : ""} onChange={(e) => { const v = digits(e.target.value); setSaveToList((s) => (t.uid in s ? s : { ...s, [t.uid]: true })); setTest(t.uid, (x) => ({ ...x, std: { ...x.std, price: v ? Number(v) : null } })); }} />
              <span>원</span>
            </div>
          </div>
        ))}
      </div>
    );
    const left = noPrice.length;
    nextLabel = left ? `${left}개 남았어요` : "다음";
    canNext = canNext && left === 0;
  }

  if (step === "change") {
    h = "표준과 다르게 할 시험이 있나요?";
    lead = "의뢰자 요청이 표준 설계와 다른 시험만 골라요. 나머지는 표준가 그대로 들어가요.";
    body = (
      <div className="qf__list" role="group" aria-label="바꿀 시험">
        {data.tests.map((t) => {
          const on = changeIds.includes(t.uid);
          return (
            <button key={t.uid} type="button" className="qf__prow" aria-pressed={on} onClick={() => setChangeIds((s) => (on ? s.filter((x) => x !== t.uid) : [...s, t.uid]))}>
              <span className="qf__box" aria-hidden="true">{on && <Check size={13} weight="bold" />}</span>
              <span className="qf__pt"><b>{t.title}</b><span className="qf__sub">{t.subtitle}</span></span>
              <span className="qf__amt tnum">{n(testLines(t, data.rules).total)}원</span>
            </button>
          );
        })}
      </div>
    );
    nextLabel = changeIds.length ? `${changeIds.length}개 바꾸기` : "모두 표준대로";
    if (changeIds.length) alt = <button type="button" className="b2" onClick={() => { setChangeIds([]); go("terms"); }}>모두 표준대로</button>;
  }

  if (step === "detail" && cur) {
    const c = testLines(cur, data.rules);
    h = `${cur.title}, 무엇이 다른가요?`;
    lead = changing.length > 1 ? `바꿀 시험 ${changing.length}개 중 ${at + 1}번째예요. 바꾼 곳만 추가 비용으로 더해요.` : "바꾼 곳만 추가 비용으로 더해요. 단가는 시험 목록에 적은 값이에요.";
    body = <DetailQ key={cur.uid} t={cur} readOnly={readOnly} set={(p) => setTest(cur.uid, p)} />;
    const zero = c.lines.filter((l) => l.amount === 0 && l.kind !== "extra");
    const rows = kindRows(cur, data.rules);
    if (testKind(cur) !== "tox") lead = changing.length > 1 ? `바꿀 시험 ${changing.length}개 중 ${at + 1}번째예요.` : "";
    cost = (
      <div className="qf__cost" aria-live="polite">
        <span className="qf__help tnum">{rows ? (c.total !== c.base ? `기관 표준 ${n(c.base)}원에서 ${c.total > c.base ? "+" : "-"}${n(Math.abs(c.total - c.base))}원` : `기관 표준 ${n(c.base)}원과 동일`) : [`표준가 ${cur.std.price != null ? n(cur.std.price) : "없음"}`, ...c.lines.map((l) => `${l.label} ${l.amount < 0 ? `- ${n(-l.amount)}` : n(l.amount)}`)].join(" + ").replace(/\+ -/g, "-")}</span>
        <b>이 시험 금액 <mark className="tnum">{n(c.total)}원</mark></b>
        {!rows && zero.length > 0 && <span className="qf__warn">{zero.map((l) => l.label.split(" · ")[0]).join(", ")} 단가가 비어 있어 0원이에요. <Link href={`/cro/catalog?item=${encodeURIComponent(cur.itemKey)}`}>시험 목록에서 적기</Link></span>}
      </div>
    );
    nextLabel = at < changing.length - 1 ? "다음 시험" : "다음";
  }

  if (step === "terms") {
    h = "거래 조건을 확인해 주세요";
    lead = "기관 기본값이 들어가 있어요. 이 견적서에서만 바뀌어요.";
    body = <TermsQ head={head} data={data} setH={setH} setDoc={setDoc} readOnly={readOnly} />;
  }

  if (step === "review") {
    const weeks = scheduleWeeks(data);
    h = "견적서가 준비됐어요";
    lead = `시험 ${data.tests.length}개${weeks ? `, 착수부터 최종 보고서까지 ${weeks}주` : ""}예요.`;
    body = (
      <>
        <p className="qf__big tnum">{n(totals.grand)}원<small>VAT 포함</small></p>
        <div className="qf__sum">
          {data.tests.map((t) => <div key={t.uid}><span>{t.title}</span><span className="tnum">{n(totals.tests.find((x) => x.uid === t.uid)?.total ?? 0)}</span></div>)}
          {totals.discount > 0 && <div><span>할인</span><span className="tnum">- {n(totals.discount)}</span></div>}
          {totals.rounding !== 0 && <div><span>단수 정리</span><span className="tnum">{totals.rounding < 0 ? "- " : "+ "}{n(Math.abs(totals.rounding))}</span></div>}
          <div><span>부가세 (10%)</span><span className="tnum">{n(totals.vat)}</span></div>
        </div>
        <div className="qf__acts">
          <Link className="b2" href={`/cro/docs/${head.id}/print`}>PDF 내려받기</Link>
          <a className="b2" href={`/api/cro/docs/${head.id}/xlsx`}>엑셀 내려받기</a>
          <Link className="qf__lk" href={`/cro/docs/${head.id}`}>문서에서 고치기</Link>
        </div>
      </>
    );
  }

  const ix = ORDER.indexOf(step);
  const showBack = ix > 0 && !(step === "client" && !isNew);
  const primary = step === "review"
    ? replyHref ? <Link className="b1" href={replyHref}>회신에 첨부</Link> : <Link className="b1" href="/cro/docs">견적서 목록으로</Link>
    : <button type="button" className="b1" disabled={!canNext} onClick={next}>{nextLabel}</button>;
  const savedLabel = readOnly ? "읽기 전용" : isNew ? "시험을 고르면 저장돼요" : saveStatus(saved, savedAt);
  const curIdx = cur ? data.tests.findIndex((t) => t.uid === cur.uid) : -1;
  const ds = docStyle(style, data);
  const preview = step === "client" || step === "kind" ? <Cover head={head} data={data} style={ds} i={1} total={pageCount(data)} />
    : step === "detail" && cur && curIdx >= 0 && testKind(cur) !== "tox" ? <DetailPage head={head} t={cur} idx={curIdx} count={data.tests.length} style={ds} i={3 + curIdx} total={pageCount(data)} data={data} />
    : <QuotePage head={head} data={data} style={ds} i={2} total={pageCount(data)} />;

  return (
    <div className="qf">
      <header className="qf__top">
        <Link className="qf__x" href="/cro/docs" aria-label="닫기" onClick={leave}><X size={20} aria-hidden="true" /></Link>
        <span className="qf__t">{isNew ? "새 견적서" : head.title}</span>
        <span role="status" className="qf__sv" data-s={saved}>{savedLabel}</span>
        <span className="qf__sp" />
        {head.id && <Link className="qf__lk qf__pc" href={`/cro/docs/${head.id}`}>문서에서 고치기</Link>}
        <button type="button" className="qf__lk qf__m" aria-pressed={peek} onClick={() => setPeek((v) => !v)}>{peek ? "질문으로" : "미리보기"}</button>
      </header>
      {offBan}

      <div className="qf__split" data-peek={peek ? "1" : undefined}>
        <section className="qf__ask" aria-labelledby="qf-h">
          <div className="qf__body" ref={bodyRef}>
            <div className="qf__steps" aria-label={`6단계 중 ${BAR[step]}단계`}>{[1, 2, 3, 4, 5, 6].map((i) => <span key={i} data-on={i <= BAR[step] ? "1" : undefined} />)}</div>
            <h1 id="qf-h" className="qf__h">{h}</h1>
            {lead && <p className="qf__lead">{lead}</p>}
            {body}
          </div>
          {cost}
          <div className="qf__foot">
            {err && <span role="alert" className="qf__err">{err}</span>}
            {showBack && <button type="button" className="b2" onClick={back}>이전</button>}
            <span className="qf__sp" />
            {alt}
            {primary}
          </div>
        </section>
        <aside className="qf__desk" aria-label="견적서 미리보기">
          <Paper>{preview}</Paper>
        </aside>
      </div>
    </div>
  );
}

/** 표준 설계와 같은 조건이거나 시험 목록에 조건이 하나뿐일 때만 시험 목록 표준가로 저장할 수 있다 */
function canSave(t: DocTest): boolean {
  const ch = t.std.choices;
  if (!ch) return true;
  return (ch.species[0] ?? "") === t.cond.species && (ch.routes[0] ?? "") === t.cond.route;
}

/** A4 한 장을 칸 너비에 맞게 줄여 보여 준다 */
function Paper({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [z, setZ] = useState(0.6);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => setZ(Math.min(1, Math.max(0.3, (el.clientWidth - 8) / 794)));
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return <div className="qf__paper" ref={ref}><div className="qf__zoom" style={{ zoom: z }}>{children}</div></div>;
}

/* ── 2. 시험 ── */
function TestsQ({ catalog, kind, rates, tests, readOnly, onChange }: { catalog: CatalogRow[]; kind: Kind; rates: Record<string, Rate[]>; tests: DocTest[]; readOnly: boolean; onChange: (t: DocTest[]) => void }) {
  const [q, setQ] = useState("");
  const [own, setOwn] = useState("");
  const cats = useMemo(() => {
    const m = new Map<string, CatalogRow[]>();
    for (const c of catalog) {
      if (q && !`${c.category} ${c.item} ${c.species.join(" ")} ${(c.routes ?? []).join(" ")} ${c.dosing ?? ""}`.toLowerCase().includes(q.toLowerCase())) continue;
      m.set(c.category, [...(m.get(c.category) ?? []), c]);
    }
    return m;
  }, [catalog, q]);
  const toggle = (c: CatalogRow) => {
    const had = tests.find((t) => t.catalogId === c.id);
    onChange(had ? tests.filter((t) => t !== had) : [...tests, testFromCatalog(c, rates[c.item_key] ?? [])]);
  };
  const manual = tests.filter((t) => !t.catalogId);
  if (!catalog.length) {
    return (
      <div className="qf__empty">
        <b>시험 목록에 담은 시험이 없어요</b>
        <span>아래에 시험 이름을 직접 적어도 돼요.</span>
        <Link className="b2 bsm" href="/cro/catalog">시험 목록 열기</Link>
        <Own value={own} setValue={setOwn} onAdd={(name) => onChange([...tests, blankTest(name, kind)])} disabled={readOnly} />
        {manual.length > 0 && <ManualList tests={manual} onRemove={(u) => onChange(tests.filter((t) => t.uid !== u))} />}
      </div>
    );
  }
  return (
    <>
      {catalog.length > 8 && <input className="inp qf__search" type="search" aria-label="시험 찾기" placeholder="시험 이름, 동물종, 투여경로로 찾기" value={q} onChange={(e) => setQ(e.target.value)} />}
      <div className="qf__list">
        {[...cats.entries()].map(([cat, rows]) => (
          <div key={cat} className="qf__cat">
            <h3>{cat}</h3>
            {rows.map((c) => {
              const on = tests.some((t) => t.catalogId === c.id);
              const cond = [c.species.join("·"), (c.routes?.length ? c.routes.join("·") : c.route), c.dosing].filter(Boolean).join(", ");
              return (
                <button key={c.id} type="button" className="qf__prow" aria-pressed={on} disabled={readOnly} onClick={() => toggle(c)}>
                  <span className="qf__box" aria-hidden="true">{on && <Check size={13} weight="bold" />}</span>
                  <span className="qf__pt"><b>{c.item}</b><span className="qf__sub">{cond || "조건 미입력"}</span></span>
                  <span className="qf__amt tnum">{c.std_price != null ? `${n(c.std_price)}원` : <span className="qf__tag">표준가 없음</span>}</span>
                </button>
              );
            })}
          </div>
        ))}
        {!cats.size && <p className="qf__help">찾는 시험이 없어요. 아래에서 직접 적어요.</p>}
      </div>
      {manual.length > 0 && <ManualList tests={manual} onRemove={(u) => onChange(tests.filter((t) => t.uid !== u))} />}
      <Own value={own} setValue={setOwn} onAdd={(name) => onChange([...tests, blankTest(name, kind)])} disabled={readOnly} />
    </>
  );
}

function Own({ value, setValue, onAdd, disabled }: { value: string; setValue: (v: string) => void; onAdd: (name: string) => void; disabled: boolean }) {
  const add = () => { const s = value.trim().slice(0, 120); if (s) { onAdd(s); setValue(""); } };
  return (
    <div className="qf__q">
      <label className="qf__lab" htmlFor="qf-own">시험 목록에 없는 시험</label>
      <div className="qf__own">
        <input id="qf-own" className="inp" value={value} placeholder="시험 이름" disabled={disabled} onChange={(e) => setValue(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }} />
        <button type="button" className="b2" disabled={disabled || !value.trim()} onClick={add}>넣기</button>
      </div>
    </div>
  );
}

function ManualList({ tests, onRemove }: { tests: DocTest[]; onRemove: (uid: string) => void }) {
  return (
    <div className="qf__cat">
      <h3>직접 적은 시험</h3>
      {tests.map((t) => (
        <div key={t.uid} className="qf__prow" aria-pressed="true">
          <span className="qf__box" aria-hidden="true"><Check size={13} weight="bold" /></span>
          <span className="qf__pt"><b>{t.title}</b><span className="qf__sub">다음 질문에서 금액을 적어요</span></span>
          <button type="button" className="qf__lk" onClick={() => onRemove(t.uid)}>빼기</button>
        </div>
      ))}
    </div>
  );
}

/* ── 4-1. 바꾸기 ── */
type Tab = "groups" | "cond" | "evals" | KTab;
function DetailQ({ t, readOnly, set }: { t: DocTest; readOnly: boolean; set: (p: Partial<DocTest> | ((t: DocTest) => DocTest)) => void }) {
  const k = testKind(t);
  const hasGroups = k === "tox" && (t.std.groups.length > 0 || t.groups.length > 0);
  const extraEvals = t.evals.filter((e) => !e.base);
  const qty = t.rates.filter((r) => r.kind === "qty");
  const kt = kindTabs(k);
  // 효력·약동학·개별 분석은 갈래 탭이 먼저. 조건·선택 항목은 뒤에, 의뢰자에게는 맨 끝
  const tabs: [Tab, string][] = k === "tox"
    ? [...(hasGroups ? [["groups", "동물 수·군 구성"] as [Tab, string]] : []), ["cond", "조건"], ...(extraEvals.length || qty.length ? [["evals", "평가항목"] as [Tab, string]] : []), ...kt]
    : [...kt.slice(0, -1), ["cond", "조건"], ...(extraEvals.length || qty.length ? [["evals", "선택 항목"] as [Tab, string]] : []), kt[kt.length - 1]];
  const [tab, setTab] = useState<Tab>(tabs[0][0]);
  const stdById = new Map(t.std.groups.map((g) => [g.id, g]));
  const setG = (id: string, p: Partial<DocGroup>) => set((x) => ({ ...x, groups: x.groups.map((g) => (g.id === id ? { ...g, ...p } : g)) }));
  const total0 = mainAnimals(t.std.groups) + recoveryAnimals(t.std.groups);
  const total1 = mainAnimals(t.groups) + recoveryAnimals(t.groups);
  const recStd = recoveryAnimals(t.std.groups);
  const ch = t.std.choices;
  const confirm = useConfirm();
  const groupsChanged = JSON.stringify(t.groups) !== JSON.stringify(t.std.groups);
  // 군 구성·동물 수를 기관 표준으로 되돌리기 전에 한 번 묻는다 (시안 c-doc-tox rv)
  const revert = async () => {
    if (await confirm({ title: "기관 표준으로 되돌릴까요?", body: "되돌리면 이 견적에서 바꾼 군 구성과 동물 수가 기관 표준 값으로 바뀝니다.", confirmLabel: "되돌리기" }))
      set((x) => ({ ...x, groups: x.std.groups.map((g) => ({ ...g })) }));
  };

  return (
    <>
      <OrigBox t={t} />
      {tabs.length > 1 && (
        <div className="chips qf__tabs" role="tablist" aria-label="바꿀 곳">
          {tabs.map(([key, label]) => <button key={key} type="button" role="tab" className="chip" aria-selected={tab === key} aria-pressed={tab === key} onClick={() => setTab(key)}>{label}</button>)}
        </div>
      )}

      {tab !== "groups" && tab !== "cond" && tab !== "evals" && <KindTab tab={tab} t={t} readOnly={readOnly} set={set} />}

      {tab === "groups" && (
        <div className="qf__q">
          <div className="qf__grp qf__grp--hd" aria-hidden="true"><span>군</span><span>암수 각</span><span>회복군 암수 각</span><span className="qf__c3">용량</span></div>
          {t.groups.map((g) => {
            const s = stdById.get(g.id);
            return (
              <div key={g.id} className="qf__grp">
                <span className="qf__gname">{g.label.replace(/^G\d+\s*/, "") || g.label}{!s && <button type="button" className="qf__gx" aria-label={`${g.label} 빼기`} disabled={readOnly} onClick={() => set((x) => ({ ...x, groups: x.groups.filter((y) => y.id !== g.id) }))}><X size={12} aria-hidden="true" /></button>}</span>
                <Stepper label={`${g.label} 암수 각`} value={g.m} was={s ? s.m : undefined} disabled={readOnly} onChange={(v) => setG(g.id, { m: v, f: v })} />
                <Stepper label={`${g.label} 회복군 암수 각`} value={g.rm} was={s ? s.rm : 0} disabled={readOnly} onChange={(v) => setG(g.id, { rm: v, rf: v })} />
                <input className="inp qf__dose qf__c3" aria-label={`${g.label} 용량`} value={g.dose} placeholder="mg/kg" disabled={readOnly} onChange={(e) => setG(g.id, { dose: e.target.value.slice(0, 40) })} />
              </div>
            );
          })}
          <span className="qf__help tnum">
            {total0 !== total1 ? `동물 ${total0}마리에서 ${total1}마리로 ${total1 > total0 ? "늘었어요" : "줄었어요"}` : `동물 ${total1}마리, 표준과 동일`}
            {recoveryAnimals(t.groups) !== recStd ? ` (회복군 ${recoveryAnimals(t.groups)}마리)` : ""}.
          </span>
          {!readOnly && (
            <button type="button" className="qf__lk qf__self" onClick={() => {
              const per = t.std.groups[0]?.m ?? t.groups[t.groups.length - 1]?.m ?? 0;
              set((x) => ({ ...x, groups: [...x.groups, { id: uid("g"), label: `G${x.groups.length + 1} 시험군`, dose: "", m: per, f: per, rm: 0, rf: 0 }] }));
            }}><Plus size={14} aria-hidden="true" /> 투여군 추가</button>
          )}
          {!readOnly && groupsChanged && t.std.groups.length > 0 && <button type="button" className="qf__lk qf__self" onClick={revert}>기관 표준으로 되돌리기</button>}
        </div>
      )}

      {tab === "cond" && (
        <div className="qf__grid2">
          <CondField label="동물종" value={t.cond.species} was={t.std.choices ? undefined : t.std.cond.species} opts={ch?.species} disabled={readOnly} onChange={(v) => (ch && ch.species.length > 1 ? set((x) => switchCond(x, { species: v })) : set((x) => ({ ...x, cond: { ...x.cond, species: v } })))} />
          <CondField label="투여경로" value={t.cond.route} was={t.std.choices ? undefined : t.std.cond.route} opts={ch?.routes} disabled={readOnly} onChange={(v) => (ch && ch.routes.length > 1 ? set((x) => switchCond(x, { route: v })) : set((x) => ({ ...x, cond: { ...x.cond, route: v } })))} />
          <CondField label="투여 기간" value={t.cond.dosing} was={t.std.cond.dosing} disabled={readOnly} onChange={(v) => set((x) => ({ ...x, cond: { ...x.cond, dosing: v } }))} />
          <CondField label="회복 기간" value={t.cond.recovery} was={t.std.cond.recovery} disabled={readOnly} onChange={(v) => set((x) => ({ ...x, cond: { ...x.cond, recovery: v } }))} />
          <CondField label="GLP" value={t.cond.glp} was={t.std.cond.glp} opts={["GLP", "Non-GLP"]} disabled={readOnly} onChange={(v) => set((x) => ({ ...x, cond: { ...x.cond, glp: v } }))} />
          <CondField label="시험 기준" value={t.cond.guideline} was={t.std.cond.guideline} disabled={readOnly} onChange={(v) => set((x) => ({ ...x, cond: { ...x.cond, guideline: v } }))} />
          {ch && t.std.price == null && <p className="qf__warn qf__span">시험 목록에 {[t.cond.species, t.cond.route].join(" · ")} 조건의 표준가가 없어요. <Link href={`/cro/catalog?item=${encodeURIComponent(t.itemKey)}`}>표준가 정하기</Link></p>}
          {ch && <p className="qf__help qf__span">동물종·투여경로를 바꾸면 시험 목록의 그 조건 표준가와 동물종 단가로 다시 계산해요.</p>}
        </div>
      )}

      {tab === "evals" && (
        <>
          {extraEvals.length > 0 && (
            <div className="qf__q">
              <span className="qf__lab">평가항목 추가</span>
              <div className="chips">
                {t.evals.map((e, k) => e.base ? null : (
                  <button key={`${e.name}-${k}`} type="button" className="chip" aria-pressed={e.on} disabled={readOnly} onClick={() => set((x) => ({ ...x, evals: x.evals.map((y, j) => (j === k ? { ...y, on: !y.on } : y)) }))}>
                    {e.name}{(() => { const r = e.rateId ? t.rates.find((x) => x.id === e.rateId) : undefined; return r?.add ? <small className="tnum"> +{n(r.add)}</small> : null; })()}
                  </button>
                ))}
              </div>
            </div>
          )}
          {qty.map((r) => (
            <div key={r.id} className="qf__q qf__qty">
              <span className="qf__lab">{r.shown}</span>
              <Stepper label={`${r.shown} 수량`} value={t.qty[r.id] ?? 0} was={0} min={-99} disabled={readOnly} unit={r.unit} onChange={(v) => set((x) => ({ ...x, qty: { ...x.qty, [r.id]: v } }))} />
            </div>
          ))}
        </>
      )}
    </>
  );
}

function CondField({ label, value, was, opts, disabled, onChange }: { label: string; value: string; was?: string; opts?: string[]; disabled: boolean; onChange: (v: string) => void }) {
  const changed = was !== undefined && was !== value;
  const id = `qf-c-${label}`;
  return (
    <div className="qf__q">
      <label className="qf__lab" htmlFor={id}>{label}{changed && <s className="qf__was">{was || "없음"}</s>}</label>
      {opts && opts.length > 1 ? (
        <select id={id} className={`inp qf__sel${changed ? " is-ch" : ""}`} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
          {(opts.includes(value) ? opts : [value, ...opts]).map((o) => <option key={o} value={o}>{o || "없음"}</option>)}
        </select>
      ) : (
        <input id={id} className={`inp${changed ? " is-ch" : ""}`} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value.slice(0, 160))} />
      )}
    </div>
  );
}

/* ── 5. 거래 조건 ── */
function TermsQ({ head, data, setH, setDoc, readOnly }: { head: DocHead; data: DocData; setH: (p: Partial<DocHead>) => void; setDoc: (p: Partial<DocData>) => void; readOnly: boolean }) {
  const presets: [string, number][] = [["2주", 14], ["30일", 30], ["60일", 60]];
  const days = head.validUntil ? Math.round((Date.parse(head.validUntil) - Date.parse(head.issuedOn)) / 864e5) : null;
  const custom = head.validUntil != null && !presets.some(([, d]) => d === days);
  const v = data.visible;
  return (
    <>
      <div className="qf__q">
        <span className="qf__lab" id="qf-valid">견적 유효기간</span>
        <div className="chips" role="group" aria-labelledby="qf-valid">
          {presets.map(([label, d]) => <button key={label} type="button" className="chip" aria-pressed={days === d} disabled={readOnly} onClick={() => setH({ validUntil: addDays(head.issuedOn, d) })}>{label}</button>)}
          <input type="date" className={`inp qf__date${custom ? " is-on" : ""}`} aria-label="유효기간 날짜 고르기" value={custom ? head.validUntil ?? "" : ""} min={head.issuedOn} disabled={readOnly} onChange={(e) => setH({ validUntil: e.target.value || null })} />
        </div>
        {head.validUntil && <span className="qf__help tnum">{head.validUntil}까지</span>}
      </div>
      <div className="qf__q">
        {/* 지급 조건 줄 (시안 c-doc-new pay): 회신 화면과 같은 칸. 합계가 100%가 아니면 칸 아래 오류 */}
        <PayScheduleField value={data.terms.pay} disabled={readOnly} onChange={(pay) => setDoc({ terms: { ...data.terms, pay } })} />
      </div>
      <div className="qf__grid2">
        <div className="qf__q">
          <label className="qf__lab" htmlFor="qf-disc">할인</label>
          <div className="numin"><input id="qf-disc" type="text" inputMode="numeric" value={data.discount ? n(data.discount) : ""} placeholder="0" disabled={readOnly} onChange={(e) => setDoc({ discount: Number(digits(e.target.value) || 0) })} /><span>원</span></div>
        </div>
        <div className="qf__q">
          <label className="qf__lab" htmlFor="qf-extra">별도 비용</label>
          <input id="qf-extra" className="inp" value={data.terms.extra} maxLength={300} placeholder="예: 시험물질 분석 별도" disabled={readOnly} onChange={(e) => setDoc({ terms: { ...data.terms, extra: e.target.value } })} />
        </div>
      </div>
      <div className="qf__q">
        <span className="qf__lab" id="qf-vis">의뢰자에게 보일 것</span>
        <div className="chips" role="group" aria-labelledby="qf-vis">
          <button type="button" className="chip" aria-pressed={v.perTest} disabled={readOnly} onClick={() => setDoc({ visible: { ...v, perTest: !v.perTest } })}>시험별 금액</button>
          <button type="button" className="chip" aria-pressed={v.perTest && v.adjust} disabled={readOnly || !v.perTest} onClick={() => setDoc({ visible: { ...v, adjust: !v.adjust } })}>추가 비용 내역</button>
          <button type="button" className="chip" aria-pressed={v.perTest && v.adjust && v.formula} disabled={readOnly || !v.perTest || !v.adjust} onClick={() => setDoc({ visible: { ...v, formula: !v.formula } })}>단가와 계산식</button>
          <button type="button" className="chip" aria-pressed={v.guide !== false} disabled={readOnly} onClick={() => setDoc({ visible: { ...v, guide: v.guide === false } })}>시험 안내 (5부)</button>
        </div>
      </div>
    </>
  );
}
