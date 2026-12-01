import Link from "next/link";
import { notFound } from "next/navigation";
import { CaretLeft } from "@phosphor-icons/react/dist/ssr";
import { isAudioFile } from "@/lib/crm-files";
import { ACT_KIND, hmKst, personLabel, ymdKst } from "@/lib/crm-shape";
import { VoiceRecord } from "./VoiceRecord";
import type { CrmCtx } from "./ctx";
import "./crm.css";
import "./layout-crm.css";

/**
 * 미팅 기록 화면 (시안 c-voice, /cro/log/[id]). 기록 하나의 녹음 · 연결(고객사 · 담당자 · 안건) · 회의록 · 이 기록에서 만든 할 일.
 * 회의록은 기록 본문(body) 한 칸이다. 시안의 요약 · 결정 두 칸은 저장할 자리가 없어 한 칸으로 둔다.
 */
export function VoiceRecordView({ c, id }: { c: CrmCtx; id: string }) {
  const { data, paths } = c;
  const a = data.activities.find((x) => x.id === id);
  if (!a) notFound();
  const deal = a.deal_id ? data.deals.find((d) => d.id === a.deal_id) ?? null : null;
  const companyId = a.company_id ?? deal?.company_id ?? null;
  const company = companyId ? data.companies.find((x) => x.id === companyId) ?? null : null;
  const people = [...new Set([a.contact_id, ...a.attendee_contacts].filter((x): x is string => !!x))]
    .map((cid) => data.contacts.find((x) => x.id === cid))
    .filter((x): x is NonNullable<typeof x> => !!x);
  const mem = new Map(data.members.map((m) => [m.id, m.name]));
  const tasks = data.tasks.filter((t) => t.activity_id === a.id);
  const audios = (a.files ?? []).filter(isAudioFile);
  const title = a.title || [company?.name, ACT_KIND[a.kind] ?? "기록"].filter(Boolean).join(" ");
  const sub = [`${ymdKst(a.occurred_at).slice(5)} ${hmKst(a.occurred_at)}`, a.duration_min ? `${audios.length ? "녹음 " : ""}${a.duration_min}분` : ""].filter(Boolean).join(" · ");
  const links = (
    <section className="cx-panel" aria-labelledby="vr-link">
      <h2 id="vr-link">연결</h2>
      <dl className="cx-props">
        <div><dt>고객사</dt><dd>{company ? <Link href={`${paths.clients}/${company.id}`} className="cx-lk">{company.name}</Link> : <span className="cx-muted">-</span>}</dd></div>
        <div><dt>담당자</dt><dd>{people.length ? people.map((p) => personLabel(p.name, p.title)).join(", ") : <span className="cx-muted">-</span>}</dd></div>
        <div><dt>안건</dt><dd>{deal ? <Link href={`${paths.deals}/${deal.id}`} className="cx-lk">{deal.title}</Link> : <span className="cx-muted">-</span>}</dd></div>
      </dl>
    </section>
  );
  const todo = tasks.length ? (
    <ul className="cx-reasons" aria-label="할 일">
      {tasks.map((t) => (
        <li key={t.id}><span>할 일</span><span>{[t.title, t.assignee ? mem.get(t.assignee) : "", t.due_on ? t.due_on.slice(5) : ""].filter(Boolean).join(" · ")}</span></li>
      ))}
    </ul>
  ) : null;
  return (
    <div className="cx">
      <header className="cx-ph">
        <div>
          <Link href={paths.log} className="cx-back"><CaretLeft size={14} aria-hidden="true" />활동</Link>
          <h1>{title}</h1>
          <p className="cx-ph__sub tnum">{sub}</p>
        </div>
      </header>
      <VoiceRecord activityId={a.id} audios={audios} body={a.body} savedAt={a.updated_at} links={links} todo={todo} />
    </div>
  );
}
