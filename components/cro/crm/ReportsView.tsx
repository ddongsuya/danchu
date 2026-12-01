import Link from "next/link";
import { CaretDown, DownloadSimple } from "@phosphor-icons/react/dist/ssr";
import { buildReport } from "@/lib/crm-deals";
import { todayKst, wonKo, ymdKst } from "@/lib/crm-shape";
import { buildQuoteFunnel, reportExtras } from "@/lib/crm-analysis";
import { EmptyState } from "@/components/ui/EmptyState";
import { qs } from "./opts";
import type { CrmCtx } from "./ctx";
import "./crm.css";
import "./layout-crm.css";

export const PERIODS = { m1: "이번 달", m3: "최근 3개월", y: "올해" } as const;
type Period = keyof typeof PERIODS;
export type ReportsQuery = { p: Period; owner: string };

export function parseReportsQuery(sp: Record<string, string | undefined>): ReportsQuery {
  return {
    p: sp.p && sp.p in PERIODS ? (sp.p as Period) : "m3",
    owner: sp.owner && /^[0-9a-f-]{36}$/.test(sp.owner) ? sp.owner : "",
  };
}

/** 기간 → [시작, 끝] (KST 날짜) */
export function periodRange(p: Period, now = Date.now()): [string, string] {
  const t = todayKst(now);
  const first = `${t.slice(0, 7)}-01`;
  if (p === "m1") return [first, t];
  if (p === "y") return [`${t.slice(0, 4)}-01-01`, t];
  const d = new Date(`${first}T12:00:00+09:00`);
  d.setUTCMonth(d.getUTCMonth() - 2);
  return [ymdKst(d), t];
}
const rate = (n: number | null) => (n == null ? "" : ` · ${n}%`);

/**
 * 분석 (시안 c-reports). 기간(이번 달 · 최근 3개월 · 올해)마다 보낸 견적 → 수주 → 계약, 실패 사유 · 수주 이유, 고객사별 · 담당 영업별 · 월별.
 * 셈은 lib/crm-analysis (보낸 견적 단위는 견적을 보낸 안건, 수주는 수주했거나 단추 요청에서 우리 견적이 선정된 안건).
 * 예전 탭(파이프라인 · 매출 예측 · 활동)은 시안에 없어 뺐다. 계산 함수(buildForecast 등)는 lib 에 남아 있다.
 * CRM 숫자는 기관 안에서만 본다. 단추의 노출 순서나 청구에는 쓰지 않는다.
 */
export function ReportsView({ c, q }: { c: CrmCtx; q: ReportsQuery }) {
  const { data, paths, now } = c;
  const [from, to] = periodRange(q.p, now);
  const owner = q.owner || null;
  const r = buildReport({ deals: data.deals, history: data.history, activities: data.activities, tasks: data.tasks, members: data.members, from, to, owner, now });
  const f = buildQuoteFunnel({ deals: data.deals, history: data.history, quotes: data.quotes, danchu: c.danchu, from, to, owner });
  const x = reportExtras({ units: f.units, deals: data.deals, from, to });
  const link = (p: Partial<ReportsQuery>) => qs(paths.reports, { p: (p.p ?? q.p) === "m3" ? null : p.p ?? q.p, owner: p.owner ?? q.owner });
  const ownerName = q.owner ? data.members.find((m) => m.id === q.owner)?.name ?? "" : "";
  const mem = new Map(data.members.map((m) => [m.id, m.name]));
  const co = new Map(data.companies.map((x) => [x.id, x.name]));
  const empty = !f.sent && !r.won && !r.lost;
  const other: Period = q.p === "m3" ? "y" : "m3";
  return (
    <div className="cx">
      <header className="cx-ph">
        <div><h1>분석</h1></div>
        <div className="cx-ph__acts">
          <nav className="cx-seg" aria-label="기간">
            {(Object.keys(PERIODS) as Period[]).map((p) => <Link key={p} href={link({ p })} aria-current={q.p === p ? "true" : undefined}>{PERIODS[p]}</Link>)}
          </nav>
          {data.members.length > 1 && (
            <details className="cx-dd">
              <summary>{ownerName || "담당 영업"}<CaretDown size={14} aria-hidden="true" /></summary>
              <ul>
                <li><Link href={link({ owner: "" })} aria-current={!q.owner ? "true" : undefined}>전체</Link></li>
                {data.members.map((m) => <li key={m.id}><Link href={link({ owner: m.id })} aria-current={q.owner === m.id ? "true" : undefined}>{m.name}</Link></li>)}
              </ul>
            </details>
          )}
          <a href={qs(paths.exportXlsx, { from, to })} className="b2 bsm"><DownloadSimple size={16} aria-hidden="true" />엑셀 내려받기</a>
        </div>
      </header>

      {empty ? (
        <EmptyState kind="filtered" title={`${PERIODS[q.p]} 보낸 견적이 없어요`} action={<Link href={link({ p: other })} className="b2 bsm">{PERIODS[other]} 보기</Link>} />
      ) : (
        <>
          <dl className="cx-stats" aria-label="기간 요약">
            <div><dt>보낸 견적</dt><dd className="tnum">{f.sent}건</dd></div>
            <div><dt>수주</dt><dd className="tnum">{f.selected}건{rate(f.selectRate)}</dd></div>
            <div><dt>계약</dt><dd className="tnum">{f.contracted}건{rate(f.overallRate)}</dd></div>
            <div><dt>평균 수주 기간</dt><dd className="tnum">{x.avgWinDays != null ? `${x.avgWinDays}일` : "-"}</dd></div>
          </dl>
          <div className="cx-rep cx-rep--half">
            <div className="cx-rep__col">
              <section className="cx-panel" aria-labelledby="r-qf">
                <h2 id="r-qf">보낸 견적 → 수주 → 계약</h2>
                <Bars rows={[["보낸 견적", f.sent], ["수주", f.selected], ["계약", f.contracted]]} />
              </section>
              <ReasonPanel id="r-lost" title="실패 사유" rows={r.reasons} none="이 기간에 실패한 안건이 없어요" />
              <ReasonPanel id="r-won" title="수주 이유" rows={r.wonReasons} none="이 기간에 수주한 안건이 없어요" />
            </div>
            <div className="cx-rep__col">
              <section className="cx-panel" aria-labelledby="r-co">
                <h2 id="r-co">고객사별</h2>
                <div className="cx-tablewrap cx-tablewrap--flat">
                  <table className="cx-table">
                    <thead><tr><th>고객사</th><th className="r">보낸 견적</th><th className="r">수주</th><th className="r">계약</th><th className="r">수주율</th></tr></thead>
                    <tbody>
                      {f.byCompany.slice(0, 20).map((row) => (
                        <tr key={row.id ?? "none"}>
                          <td>{row.id ? <Link href={`${paths.clients}/${row.id}`} className="cx-tlink">{co.get(row.id) ?? "고객사"}</Link> : "고객사 정하지 않음"}</td>
                          <td className="r tnum">{row.sent}</td><td className="r tnum">{row.selected}</td><td className="r tnum">{row.contracted}</td>
                          <td className="r tnum">{row.rate != null ? `${row.rate}%` : "-"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
              <section className="cx-panel" aria-labelledby="r-own">
                <h2 id="r-own">담당 영업별</h2>
                <div className="cx-tablewrap cx-tablewrap--flat">
                  <table className="cx-table">
                    <thead><tr><th>담당</th><th className="r">보낸 견적</th><th className="r">수주</th><th className="r">계약 금액</th></tr></thead>
                    <tbody>
                      {x.byOwner.map((row) => (
                        <tr key={row.id ?? "none"}>
                          <td>{row.id ? mem.get(row.id) ?? "담당자" : "담당 없음"}</td>
                          <td className="r tnum">{row.sent}</td><td className="r tnum">{row.selected}</td>
                          <td className="r tnum">{row.wonSum ? wonKo(row.wonSum) : "-"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
              <section className="cx-panel" aria-labelledby="r-month">
                <h2 id="r-month">월별 보낸 견적 · 수주</h2>
                <Bars wide rows={x.monthly.map((m) => [`${+m.ym.slice(5)}월`, m.sent, `수주 ${m.selected}`] as const)} />
              </section>
            </div>
          </div>
        </>
      )}
      <p className="cx-foot cx-muted">CRM 숫자는 기관 안에서만 보여요. 단추의 요청 배포나 비교표에는 쓰지 않아요.</p>
    </div>
  );
}

/** 가로 막대 (최댓값 기준 길이) */
function Bars({ rows, wide = false }: { rows: readonly (readonly [string, number, string?])[]; wide?: boolean }) {
  const max = Math.max(1, ...rows.map((r) => r[1]));
  return (
    <ul className={wide ? "cx-hbar cx-hbar--wide" : "cx-hbar"}>
      {rows.map(([label, n, sub]) => (
        <li key={label}><span>{label}</span><span className="cx-hbar__trk"><i style={{ width: `${(n / max) * 100}%` }} /></span><span className="tnum cx-muted">{n}{sub ? ` · ${sub}` : ""}</span></li>
      ))}
    </ul>
  );
}

function ReasonPanel({ id, title, rows, none }: { id: string; title: string; rows: { reason: string; count: number }[]; none: string }) {
  return (
    <section className="cx-panel" aria-labelledby={id}>
      <h2 id={id}>{title}</h2>
      {rows.length ? (
        <ul className="cx-counts">
          {rows.map((r) => <li key={r.reason}><span>{r.reason}</span><span className="tnum">{r.count}건</span></li>)}
        </ul>
      ) : <p className="cx-none">{none}</p>}
    </section>
  );
}
