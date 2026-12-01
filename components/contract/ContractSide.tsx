import type { ContractDraft } from "@/lib/contract-draft";

const won = (n: number) => n.toLocaleString("ko-KR");
const md = (ymd: string) => `${+ymd.slice(5, 7)}월 ${+ymd.slice(8, 10)}일`;

/**
 * 계약서(안) 오른쪽 칸 (시안 r-contract): 제4조 지급 줄(이름 · 비율 · 금액 · 지급 시점), 계약 금액, 불러온 기관 회신.
 * 지급 줄은 기관 회신의 지급 조건을 계약 금액으로 환산한 것 (lib/contract-draft payRowsOf). 인쇄에는 나오지 않는다.
 */
export function ContractSide({ draft, from }: { draft: ContractDraft; from: string }) {
  const rows = draft.payRows ?? [];
  return (
    <aside className="ct-side noprint" aria-labelledby="ct-pay">
      <h2 id="ct-pay">제4조 지급</h2>
      {rows.length ? (
        <ul className="ct-side__pay">
          {rows.map((r, i) => (
            <li key={i}><span className="tnum">{r.label} {r.pct}% · {won(r.amount)}</span><small>{r.when}</small></li>
          ))}
        </ul>
      ) : <p className="ct-side__none">지급 시기와 방법은 협의</p>}
      <dl className="ct-side__props">
        <div><dt>계약 금액</dt><dd className="tnum">{won(draft.total)}</dd></div>
        <div><dt>불러온 곳</dt><dd>{from} 견적 회신{draft.repliedOn ? ` · ${md(draft.repliedOn)}` : ""}</dd></div>
      </dl>
    </aside>
  );
}
