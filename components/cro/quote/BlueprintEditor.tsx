"use client";

import { useMemo, useState } from "react";
import { FileArrowUp, Plus, X } from "@phosphor-icons/react";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { acceptDraft, bpOptions, describeDo, describeWhen, evidenceLabel, type BpDo, type BpRule, type BpWhen } from "@/lib/blueprint";
import { EXAMPLE_RULES } from "@/lib/blueprint-examples";
import { SAMPLE_HISTORY } from "@/lib/blueprint-import-sample";
import { draftFingerprint, recountLocal, ruleUsage, usageLine, type QuoteRecord, type RuleUsage } from "@/lib/quote-records";
import { todayKst } from "@/lib/crm-shape";
import type { RecordSummary } from "@/lib/quote-records-db";
import { BlueprintHistory } from "./BlueprintHistory";
import { BlueprintImport } from "./BlueprintImport";

/** 시험 목록에서 고를 수 있는 시험 (항목 키 · 대분류 · 이름) */
type BpItem = { key: string; category: string; item: string };
/** 시험 목록 행에서 규칙 화면이 쓰는 부분 */
export type BpRow = { item_key: string; category: string; item: string; available: boolean; species: string[]; routes: string[] };
type Props = {
  initial: BpRule[];
  rows: BpRow[];
  readOnly?: boolean;
  /** 검토 화면: 서버에 저장하지 않고 이 화면 안에서만 바꾼다 */
  local?: boolean;
  /** "과거 견적서로 만들기"를 보인다. 파일은 견적 에이전트가 읽으므로 웹에서는 검토 화면에서만 켠다 */
  importReady?: boolean;
  /** 견적 이력 요약 (0058). 표가 아직 없으면 null 이고 이력 칸을 숨긴다 */
  history?: RecordSummary | null;
  /** 검토 화면(local)의 견적 기록. 다시 세기를 이 화면 안에서 한다 */
  localRecords?: QuoteRecord[];
  /** 켜진 규칙마다 최근 견적에서 쓰였는지 (5번). 서버가 센 값. local 이면 화면이 localRecords 로 센다 */
  usage?: Record<string, RuleUsage> | null;
  /** AI 기억 쓰기 (0060). null 이면 스위치를 숨긴다 */
  memory?: boolean | null;
};

const summaryOf = (recs: readonly QuoteRecord[]): RecordSummary => ({
  upload: recs.filter((r) => r.source === "upload")
    .sort((a, b) => (b.quotedOn ?? "").localeCompare(a.quotedOn ?? ""))
    .map((r, i) => ({ id: r.id ?? `rec-${i}`, label: r.label, quotedOn: r.quotedOn, tests: r.tests.length, via: "agent" as const, createdAt: "" })),
  danchu: recs.filter((r) => r.source === "danchu").length,
});
/** 끌지 물어볼 규칙인가 */
const needsLook = (u: RuleUsage | undefined) => !!u && u.verdict === "low" && !u.kept;
const recountNote = (n: number) => (n ? `다시 셌어요. 확인할 초안이 ${n}개예요.` : "다시 셌어요. 확인할 초안이 없어요. 이미 넣은 규칙과 같거나 버린 초안은 다시 내지 않아요.");

const n = (v: number) => v.toLocaleString("ko-KR");
const digits = (v: string) => v.replace(/[^\d]/g, "");
const ORIGIN: Record<BpRule["origin"], string> = { manual: "직접 만든 규칙", ai: "과거 견적서에서 찾은 규칙", learned: "견적서를 쓰며 쌓인 규칙" };
const DO_KIND: { key: BpDo["type"]; name: string }[] = [
  { key: "eval", name: "평가항목" },
  { key: "test", name: "다른 시험" },
  { key: "line", name: "비용 줄" },
  { key: "recovery", name: "회복시험" },
];
const blankDo = (type: BpDo["type"], items: BpItem[]): BpDo =>
  type === "eval" ? { type, name: "" } : type === "test" ? { type, itemKey: items[0]?.key ?? "", before: true } : type === "line" ? { type, label: "", amount: 0 } : { type, groups: "ctrl_high", perSex: 5 };

/**
 * 우리 기관 견적 설계도 (0057). "이 조건이면 이것을 더한다"는 규칙을 기관이 직접 고친다.
 * 켜진 규칙만 견적서 편집 화면의 시험 카드에 칩으로 보인다. 기관 안에서만 쓰고 의뢰자에게는 보이지 않는다.
 */
/** 규칙 제목. "함께" 조건으로 끝나면 "넣을 때", 아니면 "일 때"를 붙여요. */
function whenTitle(w: BpWhen): string {
  const t = describeWhen(w);
  return t.endsWith("함께") ? `${t} 넣을 때` : `${t}일 때`;
}

export function BlueprintEditor({ initial, rows, readOnly = false, local = false, importReady = false, history = null, localRecords = [], usage = null, memory = null }: Props) {
  const confirm = useConfirm();
  const [rules, setRules] = useState<BpRule[]>(initial);
  const [editing, setEditing] = useState<BpRule | "new" | null>(null);
  const [importing, setImporting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [hist, setHist] = useState<RecordSummary | null>(history);
  const [recs, setRecs] = useState<QuoteRecord[]>(localRecords);
  const [dismissed, setDismissed] = useState<Set<string>>(() => new Set());
  const [histNote, setHistNote] = useState("");
  const [serverUsage, setServerUsage] = useState<Record<string, RuleUsage> | null>(usage);
  const [mem, setMem] = useState<boolean | null>(memory);
  const use = useMemo(() => (local ? ruleUsage(rules, recs, todayKst()) : serverUsage ?? {}), [local, rules, recs, serverUsage]);
  const summary = local ? summaryOf(recs) : hist;
  const { items, species, routes } = useMemo(() => bpOptions(rows, rules), [rows, rules]);
  const drafts = useMemo(() => rules.filter((r) => r.status === "draft"), [rules]);
  // 끌지 물어볼 규칙을 위로. 나머지는 원래 순서
  const kept = useMemo(() => {
    const ks = rules.filter((r) => r.status !== "draft");
    return [...ks.filter((r) => r.status === "on" && needsLook(use[r.id])), ...ks.filter((r) => !(r.status === "on" && needsLook(use[r.id])))];
  }, [rules, use]);
  const looks = useMemo(() => kept.filter((r) => r.status === "on" && needsLook(use[r.id])).length, [kept, use]);
  const counts = useMemo(() => ({ on: kept.filter((r) => r.status === "on").length, off: kept.filter((r) => r.status === "off").length }), [kept]);

  /** 서버에 보내고 돌아온 규칙 전체로 다시 그린다. local 이면 화면 안에서만 */
  const send = async (method: "POST" | "PATCH" | "DELETE", body: unknown, localNext: () => BpRule[], url = "/api/cro/blueprint"): Promise<boolean> => {
    setErr("");
    if (local) { setRules(localNext()); return true; }
    setBusy(true);
    const r = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: method === "DELETE" ? undefined : JSON.stringify(body) }).catch(() => null);
    const d = (await r?.json().catch(() => ({}))) as { rules?: BpRule[]; usage?: Record<string, RuleUsage>; error?: string } | undefined;
    setBusy(false);
    if (!r?.ok || !d?.rules) { setErr(d?.error || "저장하지 못했어요. 잠시 뒤 다시 시도해 주세요."); return false; }
    setRules(d.rules);
    if (d.usage) setServerUsage(d.usage);
    return true;
  };

  /** AI 기억 쓰기 켜기·끄기. 규칙은 그대로 둔다 */
  const setMemory = async (on: boolean) => {
    setErr("");
    if (local) { setMem(on); return; }
    setBusy(true);
    const r = await fetch("/api/cro/blueprint", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ memory: on }) }).catch(() => null);
    const d = (await r?.json().catch(() => ({}))) as { memory?: boolean; error?: string } | undefined;
    setBusy(false);
    if (!r?.ok || typeof d?.memory !== "boolean") { setErr(d?.error || "저장하지 못했어요. 잠시 뒤 다시 시도해 주세요."); return; }
    setMem(d.memory);
  };

  const startExamples = () => send("POST", { examples: true }, () => EXAMPLE_RULES.map((r) => ({ ...r, status: "off" as const })));
  const toggle = (r: BpRule) => {
    const status = r.status === "on" ? "off" : "on";
    return send("PATCH", { id: r.id, status }, () => rules.map((x) => (x.id === r.id ? { ...x, status, usageAck: null } : x)));
  };
  /** 그대로 두기: 맞는 견적이 5건 더 쌓일 때까지 다시 묻지 않는다 */
  const keep = (r: BpRule) => {
    const seen = use[r.id]?.seen ?? 0;
    return send("PATCH", { id: r.id, keep: true }, () => rules.map((x) => (x.id === r.id ? { ...x, usageAck: { seen } } : x)));
  };
  const remove = async (r: BpRule) => {
    if (!(await confirm({ title: "이 규칙을 지울까요?", body: describeWhen(r.when), confirmLabel: "지우기", danger: true }))) return;
    await send("DELETE", null, () => rules.filter((x) => x.id !== r.id), `/api/cro/blueprint?id=${encodeURIComponent(r.id)}`);
  };
  const save = async (input: BpRule) => {
    const isNew = editing === "new";
    // 초안을 고쳐 저장하면 확인한 것으로 보고 켜진 채로 넣는다. 고치면서 고른 방식(제안·기본 포함)은 그대로 둔다
    const r: BpRule = input.status === "draft" ? { ...input, status: "on" } : input;
    const ok = await send("POST", { rule: isNew ? { ...r, id: undefined } : r }, () => (isNew ? [...rules, { ...r, id: `local-${Date.now().toString(36)}` }] : rules.map((x) => (x.id === r.id ? r : x))));
    if (ok) setEditing(null);
  };
  /** 맞아요: 초안을 켜진 채로, 견적서에서는 제안(칩)으로 넣는다 */
  const accept = (r: BpRule) => {
    const next = acceptDraft(r);
    return send("POST", { rule: next }, () => rules.map((x) => (x.id === r.id ? next : x)));
  };
  /** 버리기: 확인 전 초안이라 묻지 않고 지운다. 버린 초안은 다시 셀 때 다시 나오지 않는다 (서버는 지우면서 기억한다) */
  const discard = (r: BpRule) => {
    if (local && r.origin !== "manual") setDismissed((s) => new Set([...s, ...r.do.map((a) => draftFingerprint(r.when, a))]));
    return send("DELETE", null, () => rules.filter((x) => x.id !== r.id), `/api/cro/blueprint?id=${encodeURIComponent(r.id)}`);
  };

  /** 견적 이력 요청. 돌아온 규칙·요약으로 다시 그린다 */
  const sendRecords = async (method: "POST" | "DELETE", url: string, body?: unknown): Promise<{ saved?: number } | null> => {
    setErr("");
    setBusy(true);
    const r = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined }).catch(() => null);
    const d = (await r?.json().catch(() => ({}))) as { rules?: BpRule[]; summary?: RecordSummary; refresh?: { saved: number }; error?: string } | undefined;
    setBusy(false);
    if (!r?.ok || !d?.rules) { setErr(d?.error || "처리하지 못했어요. 잠시 뒤 다시 시도해 주세요."); return null; }
    setRules(d.rules);
    if (d.summary) setHist(d.summary);
    return d.refresh ?? {};
  };
  /** 다시 세기: 확인하지 않은 초안을 새로 센 초안으로 바꾼다. 켜거나 끈 규칙은 그대로 */
  const recount = async () => {
    if (local) {
      const r = recountLocal(recs, rules, dismissed);
      setRules(r.rules);
      setHistNote(recountNote(r.added));
      return;
    }
    const r = await sendRecords("POST", "/api/cro/blueprint/records", { mode: "refresh" });
    if (r) setHistNote(recountNote(r.saved ?? 0));
  };
  /** 올린 기록 지우기. 지운 뒤 다시 센다 */
  const removeRecord = async (id: string | "all") => {
    const one = id === "all" ? null : summary?.upload.find((x) => x.id === id);
    const ok = await confirm({
      title: one ? "이 기록을 지울까요?" : "올린 기록을 모두 지울까요?",
      body: `${one ? one.label : `올린 과거 견적서 ${summary?.upload.length ?? 0}건`}. 지운 뒤 다시 세요. 이미 넣은 규칙은 그대로 남아요.`,
      confirmLabel: "지우기",
      danger: true,
    });
    if (!ok) return;
    if (local) {
      const left = id === "all" ? [] : recs.filter((r) => r.id !== id);
      setRecs(left);
      const r = recountLocal(left, rules, dismissed);
      setRules(r.rules);
      setHistNote(recountNote(r.added));
      return;
    }
    const r = await sendRecords("DELETE", id === "all" ? "/api/cro/blueprint/records?all=1" : `/api/cro/blueprint/records?id=${encodeURIComponent(id)}`);
    if (r) setHistNote(recountNote(r.saved ?? 0));
  };
  /** 검토 화면: 예시 견적서 8건을 이력에 넣고 다시 센다 */
  const gotSample = () => {
    const have = new Set(recs.map((r) => r.id));
    const next = [...recs, ...SAMPLE_HISTORY.filter((r) => !have.has(r.id))];
    setRecs(next);
    const r = recountLocal(next, rules, dismissed);
    setRules(r.rules);
    setHistNote(recountNote(r.added));
    setImporting(false);
  };
  const showHistory = !!summary && summary.upload.length + summary.danchu > 0 && !importing && editing === null;
  const canImport = importReady && !readOnly;

  const ruleCard = (r: BpRule) =>
    editing !== "new" && editing?.id === r.id ? (
      <li key={r.id}><RuleForm initial={r} items={items} species={species} routes={routes} busy={busy} onCancel={() => setEditing(null)} onSave={save} /></li>
    ) : r.status === "draft" ? (
      <li key={r.id} className="qbp__rule is-draft">
        <p className="qbp__when">{whenTitle(r.when)}</p>
        <ul className="qbp__do">{r.do.map((a, i) => <li key={i}>{describeDo(a)}</li>)}</ul>
        {r.evidence && (
          <div className="qbp__ev">
            <p className="qbp__evn">{evidenceLabel(r.evidence)}</p>
            {!!r.evidence.files?.length && <ul className="qbp__evf" aria-label="근거 견적서">{r.evidence.files.map((f) => <li key={f}>{f}</li>)}</ul>}
          </div>
        )}
        {!readOnly && editing === null && (
          <div className="qbp__dact">
            <button type="button" className="b1 bsm" disabled={busy} onClick={() => accept(r)}>맞아요</button>
            <button type="button" className="b2 bsm" disabled={busy} onClick={() => setEditing(r)}>고치기</button>
            <button type="button" className="btxt" disabled={busy} onClick={() => discard(r)}>버리기</button>
          </div>
        )}
      </li>
    ) : (
      <li key={r.id} className={`qbp__rule${r.status === "on" ? "" : " is-off"}`}>
        <div className="qbp__top">
          <label className="qbp__sw">
            <input type="checkbox" role="switch" checked={r.status === "on"} disabled={readOnly || busy} onChange={() => toggle(r)} aria-label={`${describeWhen(r.when)} 규칙 ${r.status === "on" ? "끄기" : "켜기"}`} />
            <span>{r.status === "on" ? "켜짐" : "꺼짐"}</span>
          </label>
          <span className="qbp__mode">{r.mode === "auto" ? "기본 포함" : "제안"}</span>
        </div>
        <p className="qbp__when">{whenTitle(r.when)}</p>
        <ul className="qbp__do">{r.do.map((a, i) => <li key={i}>{describeDo(a)}</li>)}</ul>
        <p className="qbp__meta">
          {r.origin === "ai" && r.evidence ? `${evidenceLabel(r.evidence)}에서 찾은 규칙` : ORIGIN[r.origin]}
          {r.origin !== "ai" && r.evidence && <> · {evidenceLabel(r.evidence)}</>}
          {r.note && <> · {r.note}</>}
        </p>
        {r.status === "on" && needsLook(use[r.id]) ? (
          <div className="qbp__look" role="group" aria-label="자주 빼는 규칙">
            <p className="qbp__lookn">{usageLine(use[r.id], r.mode)}</p>
            <p className="qbp__lookq">이 규칙을 끌까요? 끄기 전에는 견적서에 그대로 보여요.</p>
            {!readOnly && editing === null && (
              <div className="qbp__dact">
                <button type="button" className="b2 bsm" disabled={busy} onClick={() => toggle(r)}>끄기</button>
                <button type="button" className="btxt" disabled={busy} onClick={() => keep(r)}>그대로 두기</button>
              </div>
            )}
          </div>
        ) : r.status === "on" && usageLine(use[r.id], r.mode) ? (
          <p className="qbp__use">{usageLine(use[r.id], r.mode)}</p>
        ) : null}
        {!readOnly && editing === null && (
          <div className="qbp__act">
            <button type="button" className="btxt" onClick={() => setEditing(r)}>고치기</button>
            <button type="button" className="btxt" onClick={() => remove(r)}>지우기</button>
          </div>
        )}
      </li>
    );

  return (
    <div className="qbp">
      {err && <p className="fld__err" role="alert">{err}</p>}

      {importing ? (
        <BlueprintImport local={local} onSample={gotSample} onCancel={() => setImporting(false)} />
      ) : rules.length === 0 && editing === null ? (
        <section className="qbp__empty">
          <h2 className="qsty__h2">아직 규칙이 없어요</h2>
          <p className="qed__muted">예를 들어 "반복투여 4주 이상이면 TK 병행"처럼, 우리 기관이 견적서를 쓸 때마다 챙기는 것을 규칙으로 적어 두면 견적서 시험 카드에 바로 보여요.</p>
          {!readOnly && (
            <div className="qbp__emptyact">
              <button type="button" className="b1" disabled={busy} onClick={startExamples}>예시로 시작하기</button>
              <button type="button" className="b2" disabled={busy} onClick={() => setEditing("new")}>규칙 직접 만들기</button>
              {canImport && <button type="button" className="b2" disabled={busy} onClick={() => setImporting(true)}><FileArrowUp size={16} aria-hidden="true" /> 과거 견적서로 만들기</button>}
            </div>
          )}
          <p className="fld__help">예시 규칙 6개는 꺼진 채로 들어와요. 하나씩 보고 우리 기관에 맞는 것만 켜 주세요. 금액은 예시 값이에요.</p>
        </section>
      ) : (
        <>
          {drafts.length > 0 && (
            <section className="qbp__drafts" aria-labelledby="qbp-drafts-h">
              <div>
                <h2 id="qbp-drafts-h" className="qsty__h2">확인할 초안 {drafts.length}개</h2>
                <p className="qed__muted">견적 이력에서 찾은 규칙이에요. 맞는 것만 넣어 주세요. 넣은 규칙은 켜진 채로 들어가고, 견적서에서는 칩으로 보여 눌러야 들어가요.</p>
              </div>
              <ul className="qbp__list">{drafts.map(ruleCard)}</ul>
            </section>
          )}
          <div className="qbp__bar">
            <p className="qed__muted" aria-live="polite">{kept.length ? `켜짐 ${counts.on} · 꺼짐 ${counts.off}${looks ? ` · 다시 볼 규칙 ${looks}개` : ""}` : "넣은 규칙이 아직 없어요"}</p>
            {!readOnly && editing === null && (
              <div className="qbp__baract">
                {canImport && <button type="button" className="b2 bsm" onClick={() => setImporting(true)}><FileArrowUp size={14} aria-hidden="true" /> 과거 견적서로 만들기</button>}
                <button type="button" className="b2 bsm" onClick={() => setEditing("new")}><Plus size={14} aria-hidden="true" /> 규칙 추가</button>
              </div>
            )}
          </div>
          {editing === "new" && <RuleForm items={items} species={species} routes={routes} busy={busy} onCancel={() => setEditing(null)} onSave={save} />}
          <ul className="qbp__list">{kept.map(ruleCard)}</ul>
        </>
      )}

      {showHistory && summary && (
        <BlueprintHistory summary={summary} readOnly={readOnly} busy={busy} note={histNote} onRefresh={recount} onRemove={removeRecord} memory={mem} onMemory={setMemory} />
      )}
    </div>
  );
}

type Pick = "name" | "item";

/** 규칙 하나 고치기. 조건은 시험 설계로만 (lib/blueprint BpWhen) */
function RuleForm({ initial, items, species, routes, busy, onCancel, onSave }: { initial?: BpRule; items: BpItem[]; species: string[]; routes: string[]; busy: boolean; onCancel: () => void; onSave: (r: BpRule) => void }) {
  const categories = useMemo(() => [...new Set(items.map((i) => i.category))], [items]);
  const [w, setW] = useState<BpWhen>(initial?.when ?? { category: categories[0] ?? "", match: "" });
  const [acts, setActs] = useState<BpDo[]>(initial?.do ?? [{ type: "eval", name: "" }]);
  const [mode, setMode] = useState<BpRule["mode"]>(initial?.mode ?? "suggest");
  const [note, setNote] = useState(initial?.note ?? "");
  const [pick, setPick] = useState<Pick>(initial?.when.items?.length ? "item" : "name");
  const [err, setErr] = useState("");
  const setWhen = (p: Partial<BpWhen>) => setW((x) => ({ ...x, ...p }));
  const toggleIn = (k: "species" | "routes", v: string) => {
    const cur = w[k] ?? [];
    const next = cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v];
    setWhen({ [k]: next.length ? next : undefined });
  };
  const setAct = (i: number, a: BpDo) => setActs((xs) => xs.map((x, j) => (j === i ? a : x)));
  const num = (v: string) => (digits(v) ? Math.min(520, Number(digits(v))) : undefined);

  const submit = () => {
    const when: BpWhen = { ...w };
    if (pick === "item") { delete when.match; delete when.category; } else { delete when.items; if (!when.match?.trim()) delete when.match; if (!when.category) delete when.category; }
    if (!when.items?.length && !when.category && !when.match) return setErr("어떤 시험에 쓰는 규칙인지 골라 주세요.");
    if (when.minWeeks != null && when.maxWeeks != null && when.minWeeks > when.maxWeeks) return setErr("투여 기간은 앞 칸이 뒤 칸보다 작아야 해요.");
    const done = acts.filter((a) => (a.type === "eval" ? a.name.trim() : a.type === "test" ? a.itemKey : a.type === "line" ? a.label.trim() && a.amount : a.perSex > 0));
    if (!done.length) return setErr("더할 것을 하나 이상 적어 주세요.");
    setErr("");
    onSave({ id: initial?.id ?? "", when, do: done, mode, status: initial?.status ?? "on", origin: initial?.origin ?? "manual", evidence: initial?.evidence ?? null, note: note.trim(), sort: initial?.sort ?? 0 });
  };

  return (
    <form className="qbp__form" onSubmit={(e) => { e.preventDefault(); submit(); }}>
      <h3 className="qbp__fh">{initial?.status === "draft" ? "초안 고치기" : initial ? "규칙 고치기" : "새 규칙"}</h3>

      <fieldset className="fld">
        <legend className="fld__lab">이런 시험일 때</legend>
        <div className="chips" role="radiogroup" aria-label="시험 고르는 방법">
          <button type="button" role="radio" className="chip" aria-checked={pick === "name"} onClick={() => setPick("name")}>분류와 이름으로</button>
          <button type="button" role="radio" className="chip" aria-checked={pick === "item"} onClick={() => setPick("item")}>시험 하나 고르기</button>
        </div>
        {pick === "name" ? (
          <div className="grid2">
            <label className="fld"><span className="fld__lab">분류</span>
              <select className="inp" value={w.category ?? ""} onChange={(e) => setWhen({ category: e.target.value || undefined })}>
                <option value="">모든 분류</option>
                {categories.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </label>
            <label className="fld"><span className="fld__lab">시험 이름에 든 말</span>
              <input className="inp" value={w.match ?? ""} maxLength={80} placeholder="예: 반복투여" onChange={(e) => setWhen({ match: e.target.value })} />
            </label>
          </div>
        ) : (
          <select className="inp" aria-label="시험" value={w.items?.[0] ?? ""} onChange={(e) => setWhen({ items: e.target.value ? [e.target.value] : undefined })}>
            <option value="">시험을 골라 주세요</option>
            {items.map((i) => <option key={i.key} value={i.key}>{i.category} · {i.item}</option>)}
          </select>
        )}
      </fieldset>

      <fieldset className="fld">
        <legend className="fld__lab">조건 <small>적은 것만 봐요</small></legend>
        <div className="qbp__weeks">
          <span>투여 기간</span>
          <span className="numin"><input aria-label="투여 기간 최소 주" inputMode="numeric" value={w.minWeeks ?? ""} placeholder="0" onChange={(e) => setWhen({ minWeeks: num(e.target.value) })} /><span>주 이상</span></span>
          <span className="numin"><input aria-label="투여 기간 최대 주" inputMode="numeric" value={w.maxWeeks ?? ""} placeholder="없음" onChange={(e) => setWhen({ maxWeeks: num(e.target.value) })} /><span>주 이하</span></span>
        </div>
        {species.length > 0 && (
          <div className="qbp__chiprow"><span>동물종</span>
            <div className="chips">{species.map((v) => <button key={v} type="button" className="chip" aria-pressed={!!w.species?.includes(v)} onClick={() => toggleIn("species", v)}>{v}</button>)}</div>
          </div>
        )}
        {routes.length > 0 && (
          <div className="qbp__chiprow"><span>경로</span>
            <div className="chips">{routes.map((v) => <button key={v} type="button" className="chip" aria-pressed={!!w.routes?.includes(v)} onClick={() => toggleIn("routes", v)}>{v}</button>)}</div>
          </div>
        )}
        <div className="qbp__chiprow"><span>GLP</span>
          <div className="chips" role="radiogroup" aria-label="GLP">
            {([[undefined, "상관없음"], ["GLP", "GLP"], ["Non-GLP", "Non-GLP"]] as const).map(([v, label]) => (
              <button key={label} type="button" role="radio" className="chip" aria-checked={w.glp === v} onClick={() => setWhen({ glp: v })}>{label}</button>
            ))}
          </div>
        </div>
        <div className="qbp__chiprow"><span>함께 든 시험</span>
          <div className="qbp__together">
            {(w.together ?? []).map((k) => (
              <span key={k} className="qbp__tag">{items.find((i) => i.key === k)?.item ?? k}<button type="button" aria-label="빼기" onClick={() => setWhen({ together: w.together!.filter((x) => x !== k).length ? w.together!.filter((x) => x !== k) : undefined })}><X size={12} /></button></span>
            ))}
            <select className="inp" aria-label="함께 든 시험 더하기" value="" onChange={(e) => e.target.value && setWhen({ together: [...(w.together ?? []), e.target.value] })}>
              <option value="">시험 더하기</option>
              {items.filter((i) => !w.together?.includes(i.key)).map((i) => <option key={i.key} value={i.key}>{i.category} · {i.item}</option>)}
            </select>
          </div>
        </div>
      </fieldset>

      <fieldset className="fld">
        <legend className="fld__lab">이것을 더해요</legend>
        {acts.map((a, i) => (
          <div key={i} className="qbp__actrow">
            <select className="inp qbp__kind" aria-label="더할 것 종류" value={a.type} onChange={(e) => setAct(i, blankDo(e.target.value as BpDo["type"], items))}>
              {DO_KIND.map((k) => <option key={k.key} value={k.key}>{k.name}</option>)}
            </select>
            {a.type === "eval" && <>
              <input className="inp" aria-label="평가항목 이름" value={a.name} maxLength={80} placeholder="예: TK 병행" onChange={(e) => setAct(i, { ...a, name: e.target.value })} />
              <span className="numin"><input aria-label="평가항목 금액" inputMode="numeric" value={a.amount ? n(a.amount) : ""} placeholder="시험 표준 단가" onChange={(e) => setAct(i, { ...a, amount: Number(digits(e.target.value)) || null })} /><span>원</span></span>
            </>}
            {a.type === "test" && <>
              <select className="inp" aria-label="더할 시험" value={a.itemKey} onChange={(e) => setAct(i, { ...a, itemKey: e.target.value })}>
                {items.map((it) => <option key={it.key} value={it.key}>{it.category} · {it.item}</option>)}
              </select>
              <div className="chips" role="radiogroup" aria-label="넣을 자리">
                <button type="button" role="radio" className="chip" aria-checked={!!a.before} onClick={() => setAct(i, { ...a, before: true })}>앞 단계로</button>
                <button type="button" role="radio" className="chip" aria-checked={!a.before} onClick={() => setAct(i, { ...a, before: false })}>함께</button>
              </div>
            </>}
            {a.type === "line" && <>
              <input className="inp" aria-label="비용 줄 이름" value={a.label} maxLength={80} placeholder="예: 정맥 투여" onChange={(e) => setAct(i, { ...a, label: e.target.value })} />
              <span className="numin"><input aria-label="비용 줄 금액 (빼려면 앞에 -)" inputMode="numeric" value={a.amount ? (a.amount < 0 ? `-${n(-a.amount)}` : n(a.amount)) : ""} placeholder="0" onChange={(e) => { const v = Number(digits(e.target.value)) || 0; setAct(i, { ...a, amount: e.target.value.trim().startsWith("-") ? -v : v }); }} /><span>원</span></span>
            </>}
            {a.type === "recovery" && <>
              <div className="chips" role="radiogroup" aria-label="회복군을 넣을 군">
                <button type="button" role="radio" className="chip" aria-checked={a.groups === "ctrl_high"} onClick={() => setAct(i, { ...a, groups: "ctrl_high" })}>대조군·고용량군</button>
                <button type="button" role="radio" className="chip" aria-checked={a.groups === "all"} onClick={() => setAct(i, { ...a, groups: "all" })}>모든 군</button>
              </div>
              <span className="numin"><input aria-label="회복군 성별 마리 수" inputMode="numeric" value={a.perSex || ""} placeholder="5" onChange={(e) => setAct(i, { ...a, perSex: Math.min(50, Number(digits(e.target.value)) || 0) })} /><span>마리씩</span></span>
            </>}
            {acts.length > 1 && <button type="button" className="qed__x" aria-label="더할 것 빼기" onClick={() => setActs((xs) => xs.filter((_, j) => j !== i))}><X size={14} /></button>}
          </div>
        ))}
        {acts.length < 5 && <button type="button" className="btxt" onClick={() => setActs((xs) => [...xs, { type: "eval", name: "" }])}><Plus size={14} aria-hidden="true" /> 더할 것 추가</button>}
        <p className="fld__help">평가항목 금액을 비우면 시험 표준의 추가 비용 단가를 그대로 써요. 비용 줄은 앞에 -를 붙이면 빼는 금액이 돼요.</p>
      </fieldset>

      <fieldset className="fld">
        <legend className="fld__lab">견적서에서는</legend>
        <div className="chips" role="radiogroup" aria-label="견적서에서 쓰는 방식">
          <button type="button" role="radio" className="chip" aria-checked={mode === "suggest"} onClick={() => setMode("suggest")}>제안</button>
          <button type="button" role="radio" className="chip" aria-checked={mode === "auto"} onClick={() => setMode("auto")}>기본 포함</button>
        </div>
        <p className="fld__help">{mode === "suggest" ? "시험 카드에 칩으로 보이고, 눌러야 들어가요." : "시험을 견적서에 넣을 때 바로 들어가요. 다른 시험이나 회복시험을 더하는 규칙은 기본 포함이어도 칩으로 보여요."}</p>
      </fieldset>

      <label className="fld"><span className="fld__lab">메모 <small>우리 기관만 봐요</small></span>
        <input className="inp" value={note} maxLength={300} placeholder="예: 13주 이상은 회복시험을 늘 넣어요" onChange={(e) => setNote(e.target.value)} />
      </label>

      {err && <p className="fld__err" role="alert">{err}</p>}
      <div className="qbp__formact">
        <button type="button" className="b2" onClick={onCancel}>취소</button>
        <button type="submit" className="b1" disabled={busy}>{busy ? "저장 중…" : initial?.status === "draft" ? "고쳐서 넣기" : "저장"}</button>
      </div>
    </form>
  );
}
