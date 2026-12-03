"use client";

/**
 * 기관 CRM 입력 칸 (0038). 화면(서버 컴포넌트)이 고른 값만 넘기고, 저장하면 화면을 다시 읽는다.
 * 큰 입력은 오른쪽(휴대폰은 전체 화면) 시트 하나에서 한다: <SheetButton> 안에 폼을 넣는다.
 * 미리보기(저장 안 됨)에서는 저장 요청이 막혀 오류 문구가 보인다.
 */
import { createContext, useContext, useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CaretDown, X } from "@phosphor-icons/react";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import {
  CONTACT_ROLE, CONTACT_ROLES, EVENT_KIND, EVENT_KINDS, EVENT_MODE, EVENT_MODES,
  hmKst, todayKst, ymdKst,
  type CrmCompany, type CrmContact, type CrmEvent,
  hasClash, type BusySlot,
} from "@/lib/crm-shape";

export type Opt = { id: string; name: string; sub?: string };
export type CrmOpts = {
  companies: Opt[];
  contacts: (Opt & { companyId: string })[];
  members: Opt[];
  quotes: (Opt & { companyId: string | null; dealId: string | null })[];
  deals: (Opt & { companyId: string | null })[];
  me: string;
  /** 고객 관리가 없는 요금제 (정식 서비스 뒤 Plus): 고객사·안건·견적 칸을 감춘다 */
  lite?: boolean;
};

// ─── 저장 ───
type Method = "POST" | "PATCH" | "DELETE";
export function useSend() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  async function send(kind: string, method: Method, body: Record<string, unknown>, opts: { refresh?: boolean } = {}): Promise<({ id?: string } & Record<string, unknown>) | null> {
    if (busy) return null;
    setBusy(true);
    setErr("");
    try {
      const r = await fetch(`/api/cro/crm/${kind}`, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const j = (await r.json().catch(() => ({}))) as { error?: string; id?: string } & Record<string, unknown>;
      if (!r.ok) throw new Error(j.error || (r.status === 403 ? "저장할 권한이 없어요. 미리보기에서는 저장되지 않아요." : "저장하지 못했어요. 잠시 뒤 다시 시도해 주세요."));
      if (opts.refresh !== false) router.refresh();
      return j;
    } catch (x) {
      setErr(x instanceof Error && x.message !== "Failed to fetch" ? x.message : "연결이 끊겼어요. 인터넷 연결을 확인하고 다시 눌러 주세요.");
      return null;
    } finally {
      setBusy(false);
    }
  }
  return { busy, err, setErr, send };
}

export function Err({ msg }: { msg: string }) {
  return msg ? <p className="crm-err" role="alert">{msg}</p> : null;
}

// ─── 시트 ───
const CloseCtx = createContext<() => void>(() => {});
export const useSheetClose = () => useContext(CloseCtx);
const DirtyCtx = createContext<(dirty: boolean) => void>(() => {});
/** 시트 안 폼이 입력한 내용이 있다고 알린다. 시트에 askClose 가 있으면 닫기 전에 묻는다 */
export function useSheetDirty(dirty: boolean) {
  const mark = useContext(DirtyCtx);
  useEffect(() => { mark(dirty); }, [mark, dirty]);
}

/**
 * 누르면 시트가 열리는 버튼. 시트 안 폼은 저장하면 useSheetClose()로 닫는다 (묻지 않음).
 * askClose 를 주면 입력한 내용이 있을 때 닫기·Esc·바깥 누르기에 확인 창 (시안 c-deal-new close)
 */
export function SheetButton({ label, title, className = "b2 bsm", children, open: openAtStart = false, modal = false, askClose }: { label: React.ReactNode; title: string; className?: string; children: React.ReactNode; open?: boolean; /** 가운데 창 (시안 v7 c-cal-new). 휴대폰은 아래 시트 */ modal?: boolean; askClose?: { title: string; body: string } }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const dirty = useRef(false);
  const confirm = useConfirm();
  const hid = useId();
  const show = () => { dirty.current = false; setOpen(true); requestAnimationFrame(() => ref.current?.showModal()); };
  const close = () => { ref.current?.close(); };
  const tryClose = async () => {
    if (askClose && dirty.current && !(await confirm({ title: askClose.title, body: askClose.body, confirmLabel: "닫기", cancelLabel: "계속 작성" }))) return;
    close();
  };
  useEffect(() => { if (openAtStart) show(); }, [openAtStart]);
  return (
    <>
      <button type="button" className={className} onClick={show}>{label}</button>
      {open && (
        <dialog ref={ref} className={modal ? "crm-sheet crm-sheet--modal" : "crm-sheet"} aria-labelledby={hid} onClose={() => setOpen(false)} onCancel={(e) => { if (askClose && dirty.current) { e.preventDefault(); void tryClose(); } }} onClick={(e) => { if (e.target === ref.current) void tryClose(); }}>
          <div className="crm-sheet__in">
            <header className="crm-sheet__hd">
              <h2 id={hid}>{title}</h2>
              <button type="button" className="crm-x" aria-label="닫기" onClick={() => void tryClose()}><X size={20} aria-hidden="true" /></button>
            </header>
            <DirtyCtx.Provider value={(d) => { dirty.current = d; }}>
              <CloseCtx.Provider value={close}>{children}</CloseCtx.Provider>
            </DirtyCtx.Provider>
          </div>
        </dialog>
      )}
    </>
  );
}

// ─── 작은 입력 조각 ───
export function Field({ label, htmlFor, help, error, children }: { label: string; htmlFor?: string; help?: string; error?: string; children: React.ReactNode }) {
  return (
    <div className="fld">
      {htmlFor ? <label className="fld__lab" htmlFor={htmlFor}>{label}</label> : <span className="fld__lab">{label}</span>}
      {children}
      {error ? <span className="fld__err" role="alert">{error}</span> : help && <span className="fld__help">{help}</span>}
    </div>
  );
}
export function Seg<T extends string>({ value, list, labels, onChange, label }: { value: T; list: readonly T[]; labels: Record<string, string>; onChange: (v: T) => void; label: string }) {
  return (
    <div className="crm-seg" role="group" aria-label={label}>
      {list.map((k) => <button key={k} type="button" aria-pressed={value === k} onClick={() => onChange(k)}>{labels[k]}</button>)}
    </div>
  );
}
export function Pick({ opts, value, onChange, label, empty }: { opts: Opt[]; value: string[]; onChange: (v: string[]) => void; label: string; empty: string }) {
  if (!opts.length) return <p className="fld__help">{empty}</p>;
  return (
    <div className="chips" role="group" aria-label={label}>
      {opts.map((o) => {
        const on = value.includes(o.id);
        return <button key={o.id} type="button" className="chip chip--sm" aria-pressed={on} onClick={() => onChange(on ? value.filter((x) => x !== o.id) : [...value, o.id])}>{o.name}</button>;
      })}
    </div>
  );
}
export function Select({ id, value, onChange, children }: { id: string; value: string; onChange: (v: string) => void; children: React.ReactNode }) {
  return (
    <div className="selwrap">
      <select id={id} className="sel" value={value} onChange={(e) => onChange(e.target.value)}>{children}</select>
      <CaretDown size={16} aria-hidden="true" />
    </div>
  );
}
export function Actions({ busy, label, children }: { busy: boolean; label: string; children?: React.ReactNode }) {
  return (
    <div className="crm-acts">
      {children}
      <button type="submit" className="b1" disabled={busy}>{busy ? "저장 중" : label}</button>
    </div>
  );
}

// ─── 고객사 ───
export function CompanyForm({ company, members = [], existing = [], clientsPath = "/cro/clients" }: { company?: CrmCompany; members?: Opt[]; /** 새 고객사: 같은 메일 도메인을 찾을 기존 고객사 (시안 c-client-new dup) */ existing?: { id: string; name: string; domain: string | null }[]; clientsPath?: string }) {
  const close = useSheetClose();
  const router = useRouter();
  const { busy, err, setErr, send } = useSend();
  const [dup, setDup] = useState<{ id: string; name: string } | null>(null);
  const [failed, setFailed] = useState(false);
  const [v, setV] = useState({
    name: company?.name ?? "", aliases: (company?.aliases ?? []).join(", "), industry: company?.industry ?? "", biz_no: company?.biz_no ?? "",
    address: company?.address ?? "", website: company?.website ?? "", memo: company?.memo ?? "", email_domain: company?.email_domain ?? "", owner: company?.owner ?? "",
  });
  const set = (p: Partial<typeof v>) => setV({ ...v, ...p });
  const [tried, setTried] = useState(false);
  // 새 고객사의 첫 담당자 (선택, 시안 c-client-new): 이름을 적으면 고객사를 만든 뒤 담당자로 넣는다
  const [first, setFirst] = useState({ name: "", email: "" });
  async function save(e: React.FormEvent) {
    e.preventDefault();
    // 칸 오류는 칸 바로 아래 (시안 검토판 c-client-new~ferr)
    if (!v.name.trim()) { setTried(true); document.getElementById("co-name")?.focus(); return; }
    if (!company && first.email.trim() && !first.name.trim()) { setTried(true); document.getElementById("co-fc-name")?.focus(); return; }
    // 같은 메일 도메인의 고객사가 있으면 추가 전에 한 번 알린다. "그대로 추가"를 누르면 그대로 만든다
    const dom = v.email_domain.trim().toLowerCase().replace(/^@/, "");
    const same = !company && !dup && dom ? existing.find((x) => (x.domain ?? "").toLowerCase() === dom) : undefined;
    if (same) { setDup({ id: same.id, name: same.name }); return; }
    const r = await send("companies", company ? "PATCH" : "POST", { ...(company ? { id: company.id } : {}), ...v, owner: v.owner || null });
    setFailed(!r);
    if (!r) {
      if (!company) setErr("고객사를 추가하지 못했어요. 입력한 내용은 그대로 있어요.");
      return;
    }
    if (!company && r.id && first.name.trim()) {
      // 담당자를 넣지 못해도 고객사는 만들어졌으니 상세로 간다. 담당자 탭에서 다시 추가할 수 있다
      await send("contacts", "POST", { company_id: r.id, name: first.name.trim(), email: first.email.trim() });
    }
    close();
    if (!company && r.id) router.push(`${location.pathname.replace(/\/$/, "")}/${r.id}`);
  }
  return (
    <form className="crm-form" onSubmit={save}>
      <Field label="고객사 이름" htmlFor="co-name" error={tried && !v.name.trim() ? "고객사 이름을 입력해 주세요." : undefined}><input id="co-name" className="inp" value={v.name} maxLength={200} aria-invalid={(tried && !v.name.trim()) || undefined} onChange={(e) => set({ name: e.target.value })} /></Field>
      <Field label="다른 표기" htmlFor="co-alias" help="영문명, 예전 이름처럼 같은 회사를 부르는 이름. 쉼표로 나눠요. 단추에서 선정될 때 이 이름으로도 찾아 묶어요.">
        <input id="co-alias" className="inp" value={v.aliases} maxLength={600} onChange={(e) => set({ aliases: e.target.value })} />
      </Field>
      <div className="grid2">
        <Field label="업종" htmlFor="co-ind"><input id="co-ind" className="inp" value={v.industry} maxLength={60} placeholder="제약사, 바이오텍, 의료기기" onChange={(e) => set({ industry: e.target.value })} /></Field>
        <Field label="사업자등록번호" htmlFor="co-biz"><input id="co-biz" className="inp tnum" inputMode="numeric" value={v.biz_no} maxLength={12} placeholder="000-00-00000" onChange={(e) => set({ biz_no: e.target.value })} /></Field>
      </div>
      <Field label="주소" htmlFor="co-addr"><input id="co-addr" className="inp" value={v.address} maxLength={300} onChange={(e) => set({ address: e.target.value })} /></Field>
      <Field label="웹사이트" htmlFor="co-web"><input id="co-web" className="inp" type="url" value={v.website} maxLength={300} placeholder="https://" onChange={(e) => set({ website: e.target.value })} /></Field>
      <Field label="메모" htmlFor="co-memo"><textarea id="co-memo" className="ta" rows={3} value={v.memo} maxLength={4000} onChange={(e) => set({ memo: e.target.value })} /></Field>
      <div className="grid2">
        <Field label="메일 도메인" htmlFor="co-dom" help="담당자 메일 주소에서 @ 뒤 부분이에요."><input id="co-dom" className="inp" value={v.email_domain} maxLength={120} placeholder="garambio.co.kr" onChange={(e) => { set({ email_domain: e.target.value }); setDup(null); }} /></Field>
        {members.length > 0 && (
          <Field label="담당 영업" htmlFor="co-own">
            <Select id="co-own" value={v.owner} onChange={(owner) => set({ owner })}>
              <option value="">정하지 않음</option>
              {members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </Select>
          </Field>
        )}
      </div>
      {!company && (
        <fieldset className="crm-fs">
          <legend className="fld__lab">첫 담당자 (선택)</legend>
          <div className="grid2">
            <Field label="이름" htmlFor="co-fc-name" error={!first.name.trim() && first.email.trim() && tried ? "담당자 이름을 입력해 주세요." : undefined}><input id="co-fc-name" className="inp" value={first.name} maxLength={100} onChange={(e) => setFirst({ ...first, name: e.target.value })} /></Field>
            <Field label="메일" htmlFor="co-fc-mail"><input id="co-fc-mail" className="inp" type="email" value={first.email} maxLength={200} onChange={(e) => setFirst({ ...first, email: e.target.value })} /></Field>
          </div>
        </fieldset>
      )}
      {dup && (
        <div className="crm-note" role="status">
          <p>같은 메일 도메인의 고객사가 있어요: {dup.name}</p>
          <span className="crm-acts">
            <a className="b2 bsm" href={`${clientsPath}/${dup.id}`}>그 고객사 열기</a>
          </span>
        </div>
      )}
      <Err msg={err} />
      <Actions busy={busy} label={company ? "고객사 저장" : dup ? "그대로 추가" : failed ? "다시 추가" : "추가"} />
    </form>
  );
}

// ─── 담당자 ───
export function ContactForm({ companyId, contact, dealId }: { companyId: string; contact?: CrmContact; dealId?: string }) {
  const close = useSheetClose();
  const { busy, err, send } = useSend();
  const [v, setV] = useState({
    name: contact?.name ?? "", dept: contact?.dept ?? "", title: contact?.title ?? "", role: contact?.role ?? "", email: contact?.email ?? "",
    phone: contact?.phone ?? "", mobile: contact?.mobile ?? "", memo: contact?.memo ?? "", preferred: contact?.preferred ?? "",
  });
  const set = (p: Partial<typeof v>) => setV({ ...v, ...p });
  const [tried, setTried] = useState(false);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!v.name.trim()) { setTried(true); document.getElementById("ct-name")?.focus(); return; }
    const r = await send("contacts", contact ? "PATCH" : "POST", { ...(contact ? { id: contact.id } : { company_id: companyId, deal_id: dealId ?? null }), ...v, role: v.role || null });
    if (r) close();
  }
  async function remove() {
    if (!contact) return;
    const r = await send("contacts", "DELETE", { id: contact.id });
    if (r) { close(); location.assign(location.pathname); }
  }
  return (
    <form className="crm-form" onSubmit={save}>
      {contact?.danchu_key && <p className="crm-note">단추에서 선정될 때 의뢰자가 적은 이름·연락처로 만들어졌어요. 고쳐도 단추 요청서는 바뀌지 않아요.</p>}
      <Field label="이름" htmlFor="ct-name" error={tried && !v.name.trim() ? "이름을 입력해 주세요." : undefined}><input id="ct-name" className="inp" value={v.name} maxLength={100} aria-invalid={(tried && !v.name.trim()) || undefined} onChange={(e) => set({ name: e.target.value })} /></Field>
      <div className="grid2">
        <Field label="소속" htmlFor="ct-dept"><input id="ct-dept" className="inp" value={v.dept} maxLength={100} placeholder="비임상팀" onChange={(e) => set({ dept: e.target.value })} /></Field>
        <Field label="직책" htmlFor="ct-title"><input id="ct-title" className="inp" value={v.title} maxLength={60} placeholder="팀장" onChange={(e) => set({ title: e.target.value })} /></Field>
      </div>
      <Field label="이 고객사에서 맡은 일">
        <div className="chips" role="group" aria-label="맡은 일">
          {CONTACT_ROLES.map((k) => <button key={k} type="button" className="chip chip--sm" aria-pressed={v.role === k} onClick={() => set({ role: v.role === k ? "" : k })}>{CONTACT_ROLE[k]}</button>)}
        </div>
      </Field>
      <Field label="이메일" htmlFor="ct-mail"><input id="ct-mail" className="inp" type="email" value={v.email} maxLength={200} onChange={(e) => set({ email: e.target.value })} /></Field>
      <div className="grid2">
        <Field label="전화" htmlFor="ct-tel"><input id="ct-tel" className="inp tnum" type="tel" value={v.phone} maxLength={40} onChange={(e) => set({ phone: e.target.value })} /></Field>
        <Field label="휴대폰" htmlFor="ct-mob"><input id="ct-mob" className="inp tnum" type="tel" value={v.mobile} maxLength={40} onChange={(e) => set({ mobile: e.target.value })} /></Field>
      </div>
      <Field label="선호 연락" htmlFor="ct-pref"><input id="ct-pref" className="inp" value={v.preferred} maxLength={40} placeholder="메일 후 통화" onChange={(e) => set({ preferred: e.target.value })} /></Field>
      <Field label="메모" htmlFor="ct-memo"><textarea id="ct-memo" className="ta" rows={2} value={v.memo} maxLength={2000} onChange={(e) => set({ memo: e.target.value })} /></Field>
      <Err msg={err} />
      <Actions busy={busy} label={contact ? "담당자 저장" : "담당자 추가"}>
        {contact && !contact.danchu_key && <button type="button" className="btxt" onClick={remove} disabled={busy}>지우기</button>}
      </Actions>
    </form>
  );
}

// ─── 일정 ───
export type EventPreset = { company_id?: string | null; deal_id?: string | null; contact_id?: string | null; quote_doc_id?: string | null; date?: string; kind?: string; title?: string };
export function EventForm({ opts, event, preset = {}, taken = [] }: { opts: CrmOpts; event?: CrmEvent; preset?: EventPreset; taken?: BusySlot[] }) {
  const close = useSheetClose();
  const { busy, err, send } = useSend();
  const [v, setV] = useState(() => ({
    kind: (event?.kind ?? preset.kind ?? "meeting") as (typeof EVENT_KINDS)[number],
    title: event?.title ?? preset.title ?? "",
    deal_id: event?.deal_id ?? preset.deal_id ?? "",
    date: event ? ymdKst(event.starts_at) : preset.date ?? todayKst(),
    start: event && !event.all_day ? hmKst(event.starts_at) : "14:00",
    end: event?.ends_at ? hmKst(event.ends_at) : event ? "" : "15:00",
    all_day: event?.all_day ?? false,
    mode: event?.mode ?? (preset.kind === "call" ? "phone" : "in_person"),
    location: event?.location ?? "",
    company_id: event?.company_id ?? preset.company_id ?? "",
    attendee_contacts: event ? [...new Set([event.contact_id, ...event.attendee_contacts].filter(Boolean) as string[])] : preset.contact_id ? [preset.contact_id] : [],
    attendee_members: event?.attendee_members ?? (opts.me ? [opts.me] : []),
    attendees_extra: event?.attendees_extra ?? "",
    quote_doc_id: event?.quote_doc_id ?? preset.quote_doc_id ?? "",
    requests: event?.requests ?? "",
    remind: event?.remind ?? true,
  }));
  const set = (p: Partial<typeof v>) => setV({ ...v, ...p });
  const contacts = opts.contacts.filter((c) => c.companyId === v.company_id);
  const quotes = opts.quotes.filter((q) => (v.deal_id ? q.dealId === v.deal_id : !v.company_id || q.companyId === v.company_id) || q.id === v.quote_doc_id);
  const deals = opts.deals.filter((d) => !v.company_id || d.companyId === v.company_id || d.id === v.deal_id);
  const timed = v.kind !== "deadline" && !v.all_day;
  const [tried, setTried] = useState(false);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!v.title.trim()) { setTried(true); document.getElementById("ev-title")?.focus(); return; }
    const r = await send("events", event ? "PATCH" : "POST", {
      ...(event ? { id: event.id } : {}), ...v, all_day: !timed, start: timed ? v.start : undefined, end: timed ? v.end || undefined : undefined,
      mode: v.kind === "deadline" || v.kind === "other" ? null : v.mode, company_id: v.company_id || null, deal_id: v.deal_id || null, contact_id: v.attendee_contacts[0] ?? null, quote_doc_id: v.quote_doc_id || null,
    });
    if (r) close();
  }
  async function remove() {
    if (!event) return;
    const r = await send("events", "DELETE", { id: event.id });
    if (r) { close(); location.assign(location.pathname + location.search.replace(/([?&])e=[^&]*&?/, "$1").replace(/[?&]$/, "")); }
  }
  const meet = v.kind === "meeting" || v.kind === "call";
  // 시안 v7 c-cal-new: 종류 · 제목 · 날짜와 시간 · 방식과 고객사 · 참석 담당자 · 안건. 나머지(장소·외부 참석·관련 견적·요청사항·알림)는 "더 보기"
  const more = !!(v.location || v.attendees_extra || v.quote_doc_id || v.requests || !v.remind);
  return (
    <form className="crm-form" onSubmit={save}>
      <Seg value={v.kind} list={EVENT_KINDS} labels={EVENT_KIND} label="일정 종류" onChange={(kind) => set({ kind, mode: kind === "call" ? "phone" : v.mode === "phone" ? "in_person" : v.mode })} />
      <Field label="제목" htmlFor="ev-title" error={tried && !v.title.trim() ? "제목을 입력해 주세요." : undefined}><input id="ev-title" className="inp" value={v.title} maxLength={200} aria-invalid={(tried && !v.title.trim()) || undefined} placeholder={v.kind === "deadline" ? "예: 수정 견적 회신 약속" : "예: 견적 설명 미팅"} onChange={(e) => set({ title: e.target.value })} /></Field>
      <div className="grid2 crm-dt">
        <Field label="날짜" htmlFor="ev-date"><input id="ev-date" className="inp tnum" type="date" value={v.date} required onChange={(e) => set({ date: e.target.value })} /></Field>
        {timed ? (
          <div className="fld">
            <span className="fld__lab" id="ev-time">시간</span>
            <div className="crm-time" role="group" aria-labelledby="ev-time">
              <input id="ev-s" className="inp tnum" type="time" step={600} value={v.start} required aria-label="시작" onChange={(e) => set({ start: e.target.value })} />
              <span aria-hidden="true">~</span>
              <input id="ev-e" className="inp tnum" type="time" step={600} value={v.end} aria-label="끝" onChange={(e) => set({ end: e.target.value })} />
            </div>
          </div>
        ) : <Field label="시간"><p className="crm-static">하루 종일</p></Field>}
      </div>
      {timed && hasClash(taken, v, event?.id ?? null) && <p className="crm-hint" role="status">같은 시간에 다른 일정이 있어요.</p>}
      {v.kind !== "deadline" && <label className="crm-check"><input type="checkbox" checked={v.all_day} onChange={(e) => set({ all_day: e.target.checked })} /> 시간 없이 그날 하루</label>}
      <div className={meet && !opts.lite ? "grid2" : undefined}>
        {meet && (
          <Field label="방식">
            <div className="chips" role="group" aria-label="방식">
              {EVENT_MODES.map((k) => <button key={k} type="button" className="chip chip--sm" aria-pressed={v.mode === k} onClick={() => set({ mode: k })}>{EVENT_MODE[k]}</button>)}
            </div>
          </Field>
        )}
        {!opts.lite && <Field label="고객사" htmlFor="ev-co">
          <Select id="ev-co" value={v.company_id} onChange={(company_id) => set({ company_id, attendee_contacts: [], quote_doc_id: "" })}>
            <option value="">고르지 않음 (내부 일정)</option>
            {opts.companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
        </Field>}
      </div>
      <Field label="참석 담당자"><Pick opts={opts.members} value={v.attendee_members} onChange={(attendee_members) => set({ attendee_members })} label="참석 담당자" empty="" /></Field>
      {v.company_id && <Field label="고객사 참석"><Pick opts={contacts} value={v.attendee_contacts} onChange={(attendee_contacts) => set({ attendee_contacts })} label="고객사 참석" empty="이 고객사에 담당자가 없어요. 고객사 화면에서 먼저 추가해 주세요." /></Field>}
      {!opts.lite && deals.length > 0 && (
        <Field label="안건" htmlFor="ev-deal">
          <Select id="ev-deal" value={v.deal_id} onChange={(deal_id) => set({ deal_id, company_id: opts.deals.find((d) => d.id === deal_id)?.companyId ?? v.company_id })}>
            <option value="">안건 없음</option>
            {deals.map((d) => <option key={d.id} value={d.id}>{d.name}{d.sub ? ` · ${d.sub}` : ""}</option>)}
          </Select>
        </Field>
      )}
      <details className="crm-more" open={more || undefined}>
        <summary>더 보기</summary>
        <div className="crm-form">
          {meet && <Field label={v.mode === "video" ? "회의 링크" : v.mode === "phone" ? "연락처" : "장소"} htmlFor="ev-loc"><input id="ev-loc" className="inp" value={v.location} maxLength={300} onChange={(e) => set({ location: e.target.value })} /></Field>}
          <Field label="그 밖의 참석" htmlFor="ev-extra"><input id="ev-extra" className="inp" value={v.attendees_extra} maxLength={300} placeholder="외부 참석자 이름" onChange={(e) => set({ attendees_extra: e.target.value })} /></Field>
          {!opts.lite && <Field label="관련 견적" htmlFor="ev-q">
            <Select id="ev-q" value={v.quote_doc_id} onChange={(quote_doc_id) => set({ quote_doc_id })}>
              <option value="">없음</option>
              {quotes.map((q) => <option key={q.id} value={q.id}>{q.name}{q.sub ? ` · ${q.sub}` : ""}</option>)}
            </Select>
          </Field>}
          <Field label="요청사항" htmlFor="ev-req"><textarea id="ev-req" className="ta" rows={3} value={v.requests} maxLength={2000} placeholder="미팅에서 다룰 것, 고객사가 미리 부탁한 것" onChange={(e) => set({ requests: e.target.value })} /></Field>
          <label className="crm-check"><input type="checkbox" checked={v.remind} onChange={(e) => set({ remind: e.target.checked })} /> 전날 아침 9시에 메일·앱 알림 받기</label>
        </div>
      </details>
      <Err msg={err} />
      <Actions busy={busy} label={event ? "일정 저장" : "잡기"}>
        {event ? <button type="button" className="btxt" onClick={remove} disabled={busy}>일정 지우기</button> : <button type="button" className="b2" onClick={close} disabled={busy}>취소</button>}
      </Actions>
    </form>
  );
}

/**
 * 되돌릴 수 없는 CRM 동작을 확인 창에서 처리한다 (창 안에서 처리 중 · 실패 · 다시). 성공하면 true.
 * 시안 검토판: 제목은 해요체 질문, 결과 문장은 합니다체 한 문장
 */
export function useCrmConfirm() {
  const confirm = useConfirm();
  return (o: { title: string; body: string; ok: string; pending: string; fail: string; kind: string; method: Method; payload: Record<string, unknown> }) =>
    confirm({
      title: o.title,
      body: o.body,
      confirmLabel: o.ok,
      pendingLabel: o.pending,
      retryLabel: `다시 ${o.ok}`,
      danger: true,
      action: async () => {
        const r = await fetch(`/api/cro/crm/${o.kind}`, { method: o.method, headers: { "content-type": "application/json" }, body: JSON.stringify(o.payload) }).catch(() => null);
        if (!r?.ok) {
          const j = (await r?.json().catch(() => ({}))) as { error?: string } | undefined;
          throw new Error(r && r.status < 500 && r.status !== 403 && j?.error ? j.error : o.fail);
        }
      },
    });
}

/** 기록 지우기 (기록 줄 옆) */
export function ActivityDelete({ id }: { id: string }) {
  const router = useRouter();
  const ask = useCrmConfirm();
  return (
    <button type="button" className="crm-lk" onClick={async () => {
      if (await ask({ title: "기록을 지울까요?", body: "지우면 이 기록과 붙인 파일을 되돌릴 수 없습니다.", ok: "지우기", pending: "지우는 중", fail: "기록을 지우지 못했어요. 기록은 그대로예요.", kind: "activities", method: "DELETE", payload: { id } })) router.refresh();
    }}>지우기</button>
  );
}

// ─── 할 일 ───
export function TaskCheck({ id, title, done, sub }: { id: string; title: string; done: boolean; sub: string }) {
  const { busy, err, send } = useSend();
  const [on, setOn] = useState(done);
  useEffect(() => setOn(done), [done]);
  const hid = useId();
  return (
    <div className="crm-task" data-done={on ? "1" : "0"}>
      <input id={hid} type="checkbox" checked={on} disabled={busy} onChange={async (e) => { const next = e.target.checked; setOn(next); if (!(await send("tasks", "PATCH", { id, done: next }))) setOn(!next); }} />
      <label htmlFor={hid}><span>{title}</span>{sub && <small>{sub}</small>}</label>
      <Err msg={err} />
    </div>
  );
}

/** 할 일에 한 일 한 줄 남기기 (CRMQUOTATION TaskAction) */
export function TaskActionAdd({ taskId }: { taskId: string }) {
  const { busy, err, send } = useSend();
  const [body, setBody] = useState("");
  const hid = useId();
  return (
    <form className="crm-inline" onSubmit={async (e) => { e.preventDefault(); if (await send("task-actions", "POST", { task_id: taskId, body })) setBody(""); }}>
      <label htmlFor={hid} className="sr-only">한 일</label>
      <input id={hid} className="inp" value={body} maxLength={1000} placeholder="한 일 한 줄 · 예: 메일로 다시 물어봄" onChange={(e) => setBody(e.target.value)} />
      <button type="submit" className="b2 bsm" disabled={busy || !body.trim()}>남기기</button>
      <Err msg={err} />
    </form>
  );
}

// ─── 합치기 ───
export function MergeButton({ keep, drop, label }: { keep: string; drop: string; label: string }) {
  const router = useRouter();
  const ask = useCrmConfirm();
  return (
    <button type="button" className="crm-lk" onClick={async () => {
      if (await ask({ title: "고객사를 합칠까요?", body: "합치면 담당자·안건·기록이 한 고객사로 모이고 되돌릴 수 없습니다.", ok: "합치기", pending: "합치는 중", fail: "고객사를 합치지 못했어요. 고객사는 그대로예요.", kind: "merge", method: "POST", payload: { keep, drop } })) router.refresh();
    }}>{label}</button>
  );
}

/** 고객사 지우기 (단추에서 선정된 고객사는 서버가 막는다) */
export function CompanyDelete({ id, back }: { id: string; back: string }) {
  const ask = useCrmConfirm();
  return (
    <button type="button" className="btxt" onClick={async () => {
      if (await ask({ title: "고객사를 지울까요?", body: "지우면 담당자·기록·일정·할 일이 함께 지워지고 되돌릴 수 없습니다.", ok: "지우기", pending: "지우는 중", fail: "고객사를 지우지 못했어요. 고객사는 그대로예요.", kind: "companies", method: "DELETE", payload: { id } })) location.assign(back);
    }}>고객사 지우기</button>
  );
}
