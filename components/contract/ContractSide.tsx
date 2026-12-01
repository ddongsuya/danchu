import type { ContractDraft } from "@/lib/contract-draft";

const won = (n: number) => n.toLocaleString("ko-KR");

/**
 * 계약서(안) 오른쪽 칸 (시안 v7 c-contract · r-contract): 제4조 지급 줄과 계약 금액, 불러온 견적.
 * 지급 줄은 기관이 견적 회신에 넣은 지급 조건을 계약 금액(부가세 포함)에 맞춰 옮긴 값이다
 */
export function ContractSide({ draft }: { draft: ContractDraft }) {
  const pays = draft.pays ?? [];
  return (
    <aside className="ct-side noprint" aria-label="제4조 지급">
      <h2>제4조 지급</h2>
      {pays.length ? (
        <ul className="ct-side__pays">
          {pays.map((p, i) => (
            <li key={i}>
              <b className="tnum">{p.label} {p.pct}% · {won(p.amount)}</b>
              {p.when && <span>{p.when}</span>}
            </li>
          ))}
        </ul>
      ) : <p className="ct-side__none">갑과 을이 협의</p>}
      <dl className="ct-side__props">
        <div><dt>계약 금액</dt><dd className="tnum">{won(draft.total)}</dd></div>
        {draft.source && <div><dt>불러온 곳</dt><dd>{draft.source}</dd></div>}
      </dl>
    </aside>
  );
}
