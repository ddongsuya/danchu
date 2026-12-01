import Link from "next/link";
import { MagnifyingGlass, Microphone, Paperclip, X } from "@phosphor-icons/react/dist/ssr";
import { FEED_KINDS, FEED_PERIODS, buildFeed, filterFeed, type FeedItem, type FeedKind, type FeedQuery } from "@/lib/crm-feed";
import { dLabel, hmKst, personLabel, ymdKst } from "@/lib/crm-shape";
import { qs } from "./opts";
import type { CrmCtx } from "./ctx";
import "./crm.css";
import "./layout-crm.css";

/** 한 번에 보이는 줄 수. ponytail: 넘치면 기간·고객사로 좁힌다. 많아지면 쪽 나누기 */
const FEED_MAX = 200;

/**
 * 활동 (와이어프레임 v7 c-activity). 기관 전체의 통화·메일·미팅·메모, 할 일, 일정, 단추 요청 일을 한 목록에.
 * 머리: 전체 · 내 기록, 찾기, 기록 추가. 아래 종류 칩. 왼쪽 목록, 오른쪽 칸에 고른 줄(?sel=)의 자세한 내용.
 * 거르기는 주소(?k= 종류, co= 고객사, p= 담당자, o= 우리 담당, d= 기간, q= 찾기). 고객사·담당자 화면에서 co·p 로 들어온다.
 * 기록 추가는 같은 주소의 ?new=1 (안건에서 오면 ?deal=).
 */
export function ActivityView({ c, q }: { c: CrmCtx; q: FeedQuery }) {
  const { data, paths, now, me } = c;
  const all = buildFeed({ ...data, danchu: c.danchu });
  const scoped = filterFeed(all, { ...q, k: "" }, now);
  const rows = q.k ? scoped.filter((x) => x.kind === q.k) : scoped;
  const shown = rows.slice(0, FEED_MAX);
  const link = (p: Partial<FeedQuery>) => {
    const v = { ...q, sel: "", ...p };
    return qs(paths.log, { k: v.k || null, co: v.co || null, p: v.p || null, o: v.o || null, d: v.d === "30" ? null : v.d, q: v.q || null, sel: v.sel || null });
  };
  const co = q.co ? data.companies.find((x) => x.id === q.co) ?? null : null;
  const person = q.p ? data.contacts.find((x) => x.id === q.p) ?? null : null;
  const mem = new Map(data.members.map((m) => [m.id, m.name]));
  const sel = shown.find((x) => x.key === q.sel) ?? shown[0] ?? null;
  return (
    <div className="cx cx-act">
      <header className="cx-ph">
        <div className="cx-ph__t">
          <h1>활동</h1>
          <nav className="cx-seg" aria-label="누구 기록">
            <Link href={link({ o: "" })} aria-current={q.o !== me ? "true" : undefined}>전체</Link>
            <Link href={link({ o: me })} aria-current={q.o === me ? "true" : undefined}>내 기록</Link>
          </nav>
        </div>
        <div className="cx-ph__acts">
          <form className="cx-search" action={paths.log} role="search">
            {(["k", "co", "p", "o"] as const).map((k) => q[k] ? <input key={k} type="hidden" name={k} value={q[k]} /> : null)}
            {q.d !== "30" && <input type="hidden" name="d" value={q.d} />}
            <MagnifyingGlass size={16} aria-hidden="true" />
            <label className="sr-only" htmlFor="act-q">고객사·담당자·내용 찾기</label>
            <input id="act-q" name="q" defaultValue={q.q} placeholder="고객사 · 담당자 · 내용" maxLength={60} />
          </form>
          <Link href={`${paths.log}?new=1`} className="b1 bsm">기록 추가</Link>
        </div>
      </header>

      <div className="cx-filters">
        <nav className="cx-chips" aria-label="활동 종류">
          <Link className="cx-pill" href={link({ k: "" })} aria-current={!q.k ? "true" : undefined}>전체</Link>
          {(Object.keys(FEED_KINDS) as FeedKind[]).map((k) => (
            <Link key={k} className="cx-pill" href={link({ k })} aria-current={q.k === k ? "true" : undefined}>{FEED_KINDS[k]}</Link>
          ))}
          {co && <Link className="cx-pill" href={link({ co: "", p: "" })} aria-current="true">{co.name}{person ? ` · ${personLabel(person.name, person.title)}` : ""} <X size={12} aria-label="거르기 지우기" /></Link>}
          {q.o && q.o !== me && mem.has(q.o) && <Link className="cx-pill" href={link({ o: "" })} aria-current="true">담당 {mem.get(q.o)} <X size={12} aria-label="거르기 지우기" /></Link>}
        </nav>
        <span className="cx-count tnum">{FEED_PERIODS[q.d]} {rows.length}건</span>
      </div>

      {shown.length ? (
        <div className="cx-split cx-split--act">
          <div>
            <ol className="cx-alist">
              {shown.map((x) => <FeedRow key={x.key} x={x} href={link({ sel: x.key })} on={sel?.key === x.key} now={now} />)}
            </ol>
            {rows.length > FEED_MAX && <p className="cx-cap">최근 {FEED_MAX}건까지 보여요. 찾기로 좁혀 주세요.</p>}
          </div>
          {sel && <FeedSide x={sel} c={c} owner={sel.owner ? mem.get(sel.owner) ?? null : null} picked={!!q.sel} />}
        </div>
      ) : all.length ? <p className="cx-none">조건에 맞는 기록이 없어요</p> : (
        <section className="cx-empty">
          <h2>아직 기록이 없어요</h2>
          <div className="cx-ph__acts"><Link className="b1 bsm" href={`${paths.log}?new=1`}>기록 추가</Link></div>
        </section>
      )}
      <Link href={`${paths.log}?new=1`} className="b1 cx-mfab only-narrow">기록 추가</Link>
    </div>
  );
}

/** 목록 한 줄 (시안 v7 c-activity): "종류 · 제목", 아래 "날짜 시각 · 고객사 · 사람", 오른쪽 표 하나 */
function FeedRow({ x, href, on, now }: { x: FeedItem; href: string; on: boolean; now: number }) {
  const due = x.kind === "task" && !x.done && x.allDay ? dLabel(ymdKst(x.at), now) : null;
  const when = `${ymdKst(x.at).slice(5)}${x.allDay ? "" : ` ${hmKst(x.at)}`}`;
  return (
    <li className="cx-arow" data-k={x.kind} data-done={x.done ? "1" : "0"}>
      <Link href={href} scroll={false} aria-current={on ? "true" : undefined}>
        <span className="cx-arow__t"><b>{FEED_KINDS[x.kind]}</b> · {x.title}</span>
        <span className="cx-arow__s tnum">{[when, x.company, x.people.join(", ")].filter(Boolean).join(" · ")}</span>
        <span className="cx-arow__end">
          {x.audio && <span className="cx-chip"><Microphone size={12} aria-hidden="true" />녹음</span>}
          {x.files > 0 && <span className="cx-chip tnum" aria-label={`첨부 ${x.files}개`}><Paperclip size={12} aria-hidden="true" />{x.files}</span>}
          {x.done && <span className="cx-chip">끝냄</span>}
          {due && <span className={due.n < 0 ? "cx-flag cx-flag--warn" : "cx-chip"}>{due.label}</span>}
        </span>
      </Link>
    </li>
  );
}

/** 오른쪽 칸: 고른 줄의 일시 · 참석 · 안건 · 내용, 그 안건의 남은 할 일, 안건(없으면 고객사·캘린더) 열기 */
function FeedSide({ x, c, owner, picked }: { x: FeedItem; c: CrmCtx; owner: string | null; picked: boolean }) {
  const { data, paths, now } = c;
  const deal = x.dealId ? data.deals.find((d) => d.id === x.dealId) ?? null : null;
  const tasks = deal ? data.tasks.filter((t) => t.deal_id === deal.id && !t.done_at && `t${t.id}` !== x.key).slice(0, 3) : [];
  const href = x.dealId ? `${paths.deals}/${x.dealId}` : x.companyId ? `${paths.clients}/${x.companyId}` : x.kind === "event" ? paths.calendar : null;
  const when = `${ymdKst(x.at).slice(5)}${x.allDay ? "" : ` ${hmKst(x.at)}`}`;
  const props: [string, string][] = [
    ["일시", when],
    ["참석", [...x.people, owner ?? ""].filter(Boolean).join(", ")],
    ["안건", deal?.title ?? ""],
    // 안건 이름은 위 줄에 있으니 내용에서는 뺀다
    ["내용", deal && x.sub.startsWith(deal.title) ? x.sub.slice(deal.title.length).replace(/^ · /, "") : x.sub],
  ];
  return (
    <aside className={picked ? "cx-aside cx-aside--picked" : "cx-aside"} aria-labelledby="act-side">
      <h2 id="act-side" className="cx-aside__h">{FEED_KINDS[x.kind]}{x.company ? ` · ${x.company}` : ` · ${x.title}`}</h2>
      <dl className="cx-props">
        {props.filter(([, v]) => v).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
      </dl>
      {x.body && <p className="cx-aside__body">{x.body}</p>}
      {tasks.length > 0 && (
        <ul className="cx-aside__tasks">
          {tasks.map((t) => (
            <li key={t.id}><b>할 일</b><span>{[t.title, t.due_on ? `${t.due_on.slice(5)} ${dLabel(t.due_on, now).label}` : ""].filter(Boolean).join(" · ")}</span></li>
          ))}
        </ul>
      )}
      {href && <Link href={href} className="b1 bsm">{x.dealId ? "안건 열기" : x.companyId ? "고객사 열기" : "캘린더 열기"}</Link>}
    </aside>
  );
}
