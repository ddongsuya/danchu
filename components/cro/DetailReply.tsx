"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { Caret } from "@/components/app/ui";
import { DETAIL_STATUS_LABEL, revisedTotal, type DetailDraft, type DetailLine, type DetailReplyItem, type DetailStatus } from "@/lib/detail-quote";
import { md } from "@/lib/format";
import { Ban, testsLine } from "./CroStory";
import { OfflineBan, useOnline } from "./leave-guard";
import "./layout-request.css";

/**
 * 기관의 2차 회신 (0042). 의뢰자가 보낸 상세 조건을 보고 1차 견적에서 달라지는 줄만 고쳐 한 번 보낸다.
 * 1차 견적은 그대로 남고, 2차 총액은 1차 총액에 고친 줄의 차이를 더한 값이다.
 * 배치는 승인 시안 A안(2026-11-27, 와이어프레임 c-detail2): 기관 화면 틀 안에서 왼쪽은 묻고 답하는 기록, 오른쪽은 요약과 견적서, 아래는 보내기 막대.
 */

export type DetailReplyView = {
  no: string;
  substance: string;
  status: DetailStatus;
  replyBy: string;
  expired: boolean;
  closed: boolean;
  changed: DetailLine[];
  added: DetailLine[];
  files: { id: string; name: string; size: number }[];
  /** 의뢰자가 2차 요청에 남긴 말 (선정 전에는 가린 글) */
  note?: string;
  first: { total: number; weeks: number | null; items: { seq: number; name: string; amount: number | null; weeks: number | null; avail: string }[] };
  reply: { total: number | null; weeks: number | null; items: DetailReplyItem[]; note: string } | null;
  /** 보내기 전 자동 저장한 입력 (0053) */
  draft?: DetailDraft | null;
  draftAt?: string | null;
};

/** 2차 견적서에서 1차와 달라진 줄만 고른 입력. 의뢰자에게 남길 말은 쓰던 것을 둔다 */
function draftFromDoc(view: DetailReplyView, lines: { seq: number; amount: number; weeks: number | null }[], had: DetailDraft | null): DetailDraft | null {
  const moved = lines.flatMap((l) => {
    const it = view.first.items.find((x) => x.seq === l.seq);
    return it && l.amount > 0 && (l.amount !== it.amount || (l.weeks && l.weeks !== it.weeks)) ? [l] : [];
  });
  if (!moved.length) return had;
  return {
    revise: true, picked: moved.map((l) => l.seq),
    amt: Object.fromEntries(moved.map((l) => [l.seq, String(l.amount)])), wk: Object.fromEntries(moved.flatMap((l) => (l.weeks ? [[l.seq, String(l.weeks)]] : []))),
    assumed: had?.assumed ?? {}, reason: had?.reason ?? {}, totalWk: had?.totalWk ?? "", note: had?.note ?? "",
  };
}

type Mode = "revise" | "keep" | "decline";
const digits = (v: string) => Number(v.replace(/[^\d]/g, "")) || 0;
const num = (n: number) => n.toLocaleString("ko-KR");
/** 차이 표시: +6,000,000 / -6,000,000 */
const delta = (n: number) => `${n >= 0 ? "+" : "-"}${num(Math.abs(n))}`;

/** firstDocId: 1차 견적서(견적서 툴)가 있으면 그 수정 견적으로 2차 견적서를 쓰는 버튼을 단다 (기관 포털만, 2026-11-26 시안 v7) */
export function DetailReply({ token, view, backHref, fileToken, operator = false, preview = false, firstDocId, doc }: { token: string; view: DetailReplyView; backHref: string; fileToken?: string; operator?: boolean; preview?: boolean; firstDocId?: string; /** 2차 견적서. force: 견적서 화면에서 "회신에 첨부"로 왔다 */ doc?: { no: string; lines: { seq: number; amount: number; weeks: number | null }[]; force: boolean } }) {
  const router = useRouter();
  const [docBusy, setDocBusy] = useState(false);
  const [docErr, setDocErr] = useState("");
  const makeRound2 = async () => {
    if (!firstDocId || docBusy) return;
    setDocBusy(true);
    setDocErr("");
    try {
      const r = await fetch(`/api/cro/docs/${firstDocId}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "round2" }) });
      const j = (await r.json().catch(() => ({}))) as { id?: string; error?: string };
      if (!r.ok || !j.id) throw new Error(j.error || "견적서를 만들지 못했어요. 잠시 뒤 다시 시도해 주세요.");
      router.push(`/cro/docs/${j.id}/check`);
    } catch (e) {
      setDocErr(e instanceof Error ? e.message : "견적서를 만들지 못했어요.");
      setDocBusy(false);
    }
  };

  const open = view.status === "sent" && !view.expired && !view.closed;
  const [done, setDone] = useState<Mode | null>(open ? null : view.status === "submitted" ? "revise" : view.status === "kept" ? "keep" : view.status === "declined" ? "decline" : null);
  // 자동 저장한 입력이 있으면 그 자리에서 이어 쓴다 (0053)
  const dr0 = open ? view.draft ?? null : null;
  const dr = open && doc && (doc.force || !dr0) ? draftFromDoc(view, doc.lines, dr0) : dr0;
  const [revise, setRevise] = useState(dr?.revise ?? false);
  const [picked, setPicked] = useState<number[]>(dr?.picked ?? []);
  const [amt, setAmt] = useState<Record<number, string>>(dr?.amt ?? {});
  const [wk, setWk] = useState<Record<number, string>>(dr?.wk ?? {});
  const [assumed, setAssumed] = useState<Record<number, boolean>>(dr?.assumed ?? {});
  const [reason, setReason] = useState<Record<number, string>>(dr?.reason ?? {});
  const [totalWk, setTotalWk] = useState(dr?.totalWk ?? "");
  const [note, setNote] = useState(dr?.note ?? "");
  const [saved, setSaved] = useState<{ state: "idle" | "saving" | "saved" | "error"; at: string | null }>({ state: view.draftAt ? "saved" : "idle", at: view.draftAt ?? null });

  const items = view.first.items;
  const live = open && !done;

  // 입력이 멈추고 0.8초 뒤 저장한다. 첫 화면(불러온 값 그대로)은 저장하지 않는다
  const draftJson = JSON.stringify({ revise, picked, amt, wk, assumed, reason, totalWk, note } satisfies DetailDraft);
  // 견적서에서 채운 값은 아직 저장되지 않았다
  const lastSaved = useRef(dr === dr0 ? draftJson : "");
  useEffect(() => {
    if (!live || preview || draftJson === lastSaved.current) return;
    const ctl = new AbortController();
    const t = setTimeout(async () => {
      setSaved((v) => ({ ...v, state: "saving" }));
      try {
        const r = await fetch(`/api/quote/${token}/detail`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ draft: JSON.parse(draftJson) }), signal: ctl.signal });
        const j = (await r.json().catch(() => ({}))) as { at?: string };
        if (!r.ok) throw new Error("save");
        lastSaved.current = draftJson;
        setSaved({ state: "saved", at: j.at ?? new Date().toISOString() });
      } catch (e) {
        if ((e as Error).name !== "AbortError") setSaved((v) => ({ ...v, state: "error" }));
      }
    }, 800);
    return () => { clearTimeout(t); ctl.abort(); };
  }, [draftJson, live, preview, token]);
  const hhmm = (iso: string) => new Date(iso).toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Seoul" });
  const savedText = saved.state === "saving" ? "저장 중" : saved.state === "error" ? "저장하지 못했어요" : saved.at ? `저장됨 ${hhmm(saved.at)}` : "";
  // 고른 줄만 2차 값이 된다. 비워 둔 칸은 1차 값 그대로
  const edited: DetailReplyItem[] = items.filter((it) => picked.includes(it.seq)).map((it) => {
    const a = digits(amt[it.seq] ?? "");
    const w = digits(wk[it.seq] ?? "");
    return { seq: it.seq, amount: a > 0 && a < 1e13 ? a : it.amount, weeks: w > 0 && w <= 520 ? w : it.weeks, mode: assumed[it.seq] ? "assumed" : "as_requested", reason: assumed[it.seq] ? (reason[it.seq] ?? "").slice(0, 300) : "" };
  });
  const tw = digits(totalWk);
  const weeks = tw > 0 && tw <= 520 ? tw : view.first.weeks;
  const total = view.reply?.total ?? revisedTotal(view.first.total, items, edited);
  const shownEdits = view.reply ? view.reply.items : edited;
  const shownWeeks = view.reply ? view.reply.weeks : weeks;

  const [showPreview, setShowPreview] = useState(false);
  // 연결이 끊기면 위에 띠 (시안 c-detail2 off). 쓰는 내용은 자동 저장이라 나가기 확인은 두지 않는다
  const online = useOnline();
  const toggle = (seq: number) => setPicked((p) => (p.includes(seq) ? p.filter((x) => x !== seq) : [...p, seq]));

  // 2차 회신은 한 번이라 보내기 전에 확인 창에서 결과를 알리고, 창 안에서 보낸다 (시안 검토판 c-detail2~send · ~keep · q-detail~keep)
  const confirm = useConfirm();
  const send = async (mode: Mode) => {
    const c = mode === "revise"
      ? { title: "2차 회신을 보낼까요?", body: `보내면 의뢰자 비교표에 2차 견적 ${num(total)}원이 1차 대신 들어가고, 2차 회신은 다시 보낼 수 없습니다.`, ok: "보내기", fail: "회신을 보내지 못했어요. 잠시 후 다시 시도해 주세요." }
      : mode === "keep"
        ? { title: "1차 견적을 그대로 보낼까요?", body: `보내면 의뢰자 비교표에 1차 견적 ${num(view.first.total)}원이 2차 회신으로 표시되고, 2차 회신은 다시 보낼 수 없습니다.`, ok: "그대로 보내기", fail: "회신을 보내지 못했어요. 1차 견적은 그대로예요." }
        : { title: "이번에는 2차 견적을 내지 않을까요?", body: "보내면 1차 견적이 비교표에 그대로 남고, 2차 회신은 다시 보낼 수 없습니다.", ok: "내지 않기", fail: "회신을 보내지 못했어요. 1차 견적은 그대로예요." };
    const ok = await confirm({
      title: c.title,
      body: c.body,
      confirmLabel: c.ok,
      pendingLabel: "보내는 중",
      retryLabel: "다시 보내기",
      action: async () => {
        const r = await fetch(`/api/quote/${token}/detail`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mode, items: mode === "revise" ? edited : [], totalWeeks: weeks, note }) }).catch(() => null);
        if (!r?.ok) {
          const d = (await r?.json().catch(() => ({}))) as { error?: string } | undefined;
          throw new Error(r && r.status < 500 && d?.error ? d.error : c.fail);
        }
      },
    });
    if (ok) { setDone(mode); router.refresh(); }
  };

  // 보낸 뒤(화면을 다시 불러오기 전)에도 2차 견적 칸이 비지 않게: 그대로 보냄은 1차 금액, 안 냄은 상태 이름
  const secondShown = done && !view.reply
    ? done === "keep" ? num(view.first.total) : done === "decline" ? DETAIL_STATUS_LABEL.declined : num(total)
    : view.reply ? (view.reply.total == null ? DETAIL_STATUS_LABEL[view.status] : num(view.reply.total)) : edited.length ? num(total) : "-";
  const weeksShown = shownWeeks == null ? "-" : view.first.weeks && shownWeeks !== view.first.weeks ? `${shownWeeks}주 (1차 ${view.first.weeks}주)` : `${shownWeeks}주${view.first.weeks ? " (1차와 같음)" : ""}`;
  const fileHref = (id: string) => `/api/files/${id}${fileToken ? `?token=${fileToken}` : ""}`;

  const endText = done === "revise" ? `2차 견적 ${num(total)}원을 보냈어요.`
    : done === "keep" ? "1차 견적을 그대로 보냈어요."
      : done === "decline" ? "이번에는 2차 견적을 내지 않았어요."
        : view.closed ? "이 요청의 2차 회신이 닫혔어요. 1차 견적은 비교표에 그대로 남아요."
          : "2차 회신 기한이 지났어요. 1차 견적은 비교표에 그대로 남아요.";

  return (
    <div className="lr lr-reply dr">
      <Link href={backHref} className="crumb lr-crumb"><Caret size={14} /> 요청서</Link>
      <header className="lr-head">
        <div className="lr-head__main">
          <h1><span className="tnum">{view.no}</span><span className="lr-tail"> / {testsLine(items.map((i) => i.name)) || view.substance} · 2차 회신</span></h1>
          <p className="lr-sub tnum">2차 회신 기한 {md(view.replyBy)}</p>
        </div>
        <div className="lr-head__side">
          <button type="button" className="b2" onClick={() => setShowPreview(true)}>의뢰자 화면 미리보기</button>
        </div>
      </header>
      {showPreview && (
        <SponsorPreview
          name={view.no}
          total={view.reply?.total ?? (done === "keep" ? view.first.total : total)}
          weeks={shownWeeks}
          items={items}
          edits={done === "keep" ? [] : shownEdits}
          note={view.reply?.note ?? note}
          onClose={() => setShowPreview(false)}
        />
      )}
      {live && !online && <OfflineBan onRetry={() => router.refresh()} />}
      {!live && <Ban tone="end" action={<Link href={backHref} className="b2">요청으로 돌아가기</Link>}>{endText}</Ban>}

      <div className="dr-grid">
        <div className="dr-main">
          <section className="lr-sec" aria-labelledby="dr-cond-title">
            <div className="lr-sec__head"><h2 id="dr-cond-title">의뢰자가 더한 조건</h2></div>
            <ul className="dr-list">
              {view.changed.map((c) => (
                <li key={`c-${c.key}`}>
                  <b>{c.label}</b>
                  <span><s className="dr-was">{c.was}</s> {c.now}{c.group ? ` · ${c.group}` : ""}</span>
                </li>
              ))}
              {view.added.map((c) => (
                <li key={`a-${c.key}`}>
                  <b>{c.label}</b>
                  <span>{c.now}</span>
                </li>
              ))}
              {view.note && (
                <li>
                  <b>추가 내용</b>
                  <span className="dr-note">{view.note}</span>
                </li>
              )}
              {view.files.map((f) => (
                <li key={f.id}>
                  <a href={fileHref(f.id)}>{f.name}</a>
                  <span>첨부</span>
                </li>
              ))}
              {!view.changed.length && !view.added.length && !view.note && !view.files.length && <li><span>없음</span></li>}
            </ul>
          </section>

          {live ? (
            <section className="dr-chat" aria-label="2차 회신 쓰기">
              <p className="dr-q">1차 견적을 고쳐 보낼까요?</p>
              <p className="dr-h tnum">1차 {num(view.first.total)}원 · 회신은 한 번</p>
              <div className="chips">
                <button type="button" className="chip" aria-pressed={revise} onClick={() => setRevise(true)}>고쳐 보낼게요</button>
                <button type="button" className="chip" aria-pressed={false} onClick={() => { setRevise(false); void send("keep"); }}>1차 그대로 보낼게요</button>
                <button type="button" className="chip" aria-pressed={false} onClick={() => { setRevise(false); void send("decline"); }}>이번엔 보내기 어려워요</button>
              </div>

              {revise && (
                <>
                  <p className="dr-q">어느 줄이 달라지나요?</p>
                  <div className="chips" role="group" aria-label="달라지는 줄">
                    {items.map((it) => <button key={it.seq} type="button" className="chip" aria-pressed={picked.includes(it.seq)} onClick={() => toggle(it.seq)}>{it.name}</button>)}
                  </div>

                  {items.filter((it) => picked.includes(it.seq)).map((it) => (
                    <div className="dr-row" key={it.seq}>
                      <label className="dr-q" htmlFor={`dr-a-${it.seq}`}>{it.name}, 2차 금액은 얼마인가요?</label>
                      <p className="dr-h tnum">1차 {it.amount == null ? (it.avail === "불가" ? "수행 불가" : "미입력") : `${num(it.amount)}원`} · VAT 별도</p>
                      <div className="dr-me">
                        <input id={`dr-a-${it.seq}`} className="dr-in tnum" inputMode="numeric" autoComplete="off" placeholder={it.amount == null ? "금액" : num(it.amount)}
                          value={amt[it.seq] ? num(digits(amt[it.seq])) : ""} onChange={(e) => setAmt((m) => ({ ...m, [it.seq]: e.target.value.replace(/[^\d]/g, "").slice(0, 13) }))} />
                      </div>
                      <label className="dr-q" htmlFor={`dr-w-${it.seq}`}>기간도 달라지나요?</label>
                      <p className="dr-h tnum">1차 {it.weeks ? `${it.weeks}주` : "미입력"}</p>
                      <div className="dr-me">
                        <input id={`dr-w-${it.seq}`} className="dr-in dr-in--sm tnum" inputMode="numeric" autoComplete="off" placeholder="그대로"
                          value={wk[it.seq] ?? ""} onChange={(e) => setWk((m) => ({ ...m, [it.seq]: e.target.value.replace(/[^\d]/g, "").slice(0, 3) }))} />
                        <span className="dr-unit">주</span>
                      </div>
                      <p className="dr-q">어떤 조건으로 계산했나요?</p>
                      <div className="chips dr-me">
                        <button type="button" className="chip" aria-pressed={!assumed[it.seq]} onClick={() => setAssumed((m) => ({ ...m, [it.seq]: false }))}>요청 조건대로</button>
                        <button type="button" className="chip" aria-pressed={!!assumed[it.seq]} onClick={() => setAssumed((m) => ({ ...m, [it.seq]: true }))}>다르게 가정</button>
                      </div>
                      {assumed[it.seq] && (
                        <div className="dr-me">
                          <input className="dr-in dr-in--wide" aria-label={`${it.name} 가정한 조건`} placeholder="예: 회복군 5마리/성 기준" maxLength={300}
                            value={reason[it.seq] ?? ""} onChange={(e) => setReason((m) => ({ ...m, [it.seq]: e.target.value }))} />
                        </div>
                      )}
                    </div>
                  ))}

                  {picked.length > 0 && (
                    <>
                      <label className="dr-q" htmlFor="dr-total-w">전체 기간도 달라지나요?</label>
                      <p className="dr-h">착수부터 최종보고서까지 · 1차 {view.first.weeks ? `${view.first.weeks}주` : "미입력"}</p>
                      <div className="dr-me">
                        <input id="dr-total-w" className="dr-in dr-in--sm tnum" inputMode="numeric" autoComplete="off" placeholder="그대로" value={totalWk}
                          onChange={(e) => setTotalWk(e.target.value.replace(/[^\d]/g, "").slice(0, 3))} />
                        <span className="dr-unit">주</span>
                      </div>
                      <label className="dr-q" htmlFor="dr-note">의뢰자에게 남길 말 (선택)</label>
                      <div className="dr-me">
                        <input id="dr-note" className="dr-in dr-in--wide" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
                      </div>
                    </>
                  )}
                </>
              )}
            </section>
          ) : (
            shownEdits.length > 0 && (
              <section className="lr-sec" aria-labelledby="dr-rows-title">
                <div className="lr-sec__head"><h2 id="dr-rows-title">고친 줄</h2></div>
                <ul className="dr-list">
                  {shownEdits.map((e) => {
                    const it = items.find((i) => i.seq === e.seq);
                    if (!it) return null;
                    return (
                      <li key={e.seq}>
                        <b>{it.name}</b>
                        <span className="tnum">
                          {e.amount !== it.amount ? <><s className="dr-was">{it.amount == null ? "-" : num(it.amount)}</s> {e.amount == null ? "-" : num(e.amount)}</> : it.amount == null ? "-" : num(it.amount)}
                          {e.weeks !== it.weeks && e.weeks ? ` · ${e.weeks}주` : ""}
                          {e.mode === "assumed" && e.reason ? ` · ${e.reason}` : ""}
                        </span>
                      </li>
                    );
                  })}
                </ul>
                {view.reply?.note && <p className="lr-sub">{view.reply.note}</p>}
              </section>
            )
          )}
        </div>

        <aside className="dr-side" aria-label="2차 견적 요약">
          <dl className="lr-dl dr-props">
            <div><dt>1차 견적</dt><dd className="tnum">{num(view.first.total)}</dd></div>
            <div><dt>고친 줄</dt><dd className="tnum">{shownEdits.length ? `${shownEdits.length}줄, ${delta((view.reply?.total ?? total) - view.first.total)}` : "없음"}</dd></div>
            <div><dt>2차 견적 (VAT 별도)</dt><dd className="tnum">{secondShown}</dd></div>
            <div><dt>소요 기간</dt><dd className="tnum">{weeksShown}</dd></div>
          </dl>
          {firstDocId && (
            <section className="lr-sec" aria-labelledby="dr-doc-title">
              <div className="lr-sec__head"><h2 id="dr-doc-title">견적서</h2></div>
              <ul className="dr-list">
                <li className="dr-doc">
                  <b>{doc ? doc.no : "2차 견적서"}</b>
                  {!doc && <span>달라진 조건만 다시 계산</span>}
                  <button type="button" className="b2 bsm" disabled={docBusy || preview} onClick={makeRound2}>{docBusy ? "여는 중" : doc ? "열기" : "만들기"}</button>
                </li>
              </ul>
              {docErr && <p className="fld__err" role="alert">{docErr}</p>}
            </section>
          )}
          {operator && <p className="lr-sub">운영자 화면</p>}
        </aside>
      </div>

      {live && (
        <div className="card lr-bar">
          <div className="lr-bar__sum">
            <span className="lr-bar__k tnum">2차 합계 {num(total)} (VAT 별도)</span>
            {savedText && <span className="dr-saved tnum" role="status" data-state={saved.state}>{savedText}</span>}
          </div>
          <div className="lr-bar__acts">
            <button type="button" className="b2" disabled={preview} onClick={() => void send("keep")}>1차 그대로 보내기</button>
            <button type="button" className="b2 lr-bar__pv" onClick={() => setShowPreview(true)}>의뢰자 화면 미리보기</button>
            <button type="button" className="b1" disabled={preview || !revise || !edited.length} onClick={() => void send("revise")}>2차 회신 보내기</button>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * 의뢰자 화면 미리보기 (시안 c-detail2 · q-detail): 보내면 의뢰자 비교표의 기관 상세에 보이는 모양 그대로.
 * 총액·소요 기간, 시험별 금액(고친 줄은 1차 금액과 가정 조건 표시)과 남길 말. 기관 이름 대신 요청 번호를 둔다.
 */
function SponsorPreview({ name, total, weeks, items, edits, note, onClose }: {
  name: string; total: number; weeks: number | null;
  items: DetailReplyView["first"]["items"]; edits: DetailReplyItem[]; note: string; onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);
  const s2 = edits.length > 0;
  return (
    <dialog ref={ref} className="ix-dialog dr-pv" aria-labelledby="dr-pv-t" onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="ix-dialog__in">
        <h2 id="dr-pv-t" className="ix-dialog__title">의뢰자 화면 미리보기</h2>
        <p className="dr-pv__sub tnum">비교표 기관 상세 · {name}</p>
        <div className="dr-pv__big">
          <b className="tnum">{num(total)}</b>
          <span className="tnum">{s2 ? "2차 · " : ""}VAT 별도 · 소요 기간 {weeks ? `${weeks}주` : "미입력"}</span>
        </div>
        <h3 className="dr-pv__h">시험별 금액</h3>
        <dl className="dr-pv__props">
          {items.map((it) => {
            const e = edits.find((x) => x.seq === it.seq);
            const amount = e ? e.amount : it.amount;
            const w = e?.weeks ?? it.weeks;
            const sub = [
              w ? `${w}주` : "",
              it.avail === "조건부 가능" ? "조건부" : "",
              e && e.amount !== it.amount ? `1차 ${it.amount == null ? "미입력" : num(it.amount)}` : "",
              e?.mode === "assumed" ? "기관 가정 조건" : "",
            ].filter(Boolean).join(", ");
            return (
              <div key={it.seq}>
                <dt>{it.name}</dt>
                <dd className="tnum">{it.avail === "불가" && !e ? "수행 불가" : amount == null ? "미입력" : num(amount)}{sub && <small>{sub}</small>}</dd>
              </div>
            );
          })}
        </dl>
        {note.trim() && <p className="dr-pv__note">{note.trim()}</p>}
        <div className="ix-dialog__acts">
          <button type="button" className="b2" onClick={onClose}>닫기</button>
        </div>
      </div>
    </dialog>
  );
}
