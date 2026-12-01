import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { loadQuote } from "@/lib/quote-load";
import { viewerLoadOpts } from "@/lib/auth";
import { PrintButton } from "@/components/cro/PrintButton";
import { Caret } from "@/components/app/ui";
import { md, payTerms, todaySeoul } from "@/lib/format";
import "@/components/cro/reply-print.css";

export const dynamic = "force-dynamic";

const num = (v: string | number) => Number(v || 0).toLocaleString("ko-KR");

/**
 * 제출한 회신 PDF 저장 (시안 v7 c-reply "PDF 저장"). 회신 링크로 열고, 제출한 회신만 읽기 전용 한 장으로 보인다.
 * 브라우저 인쇄의 "PDF로 저장"을 쓴다 (서버에서 파일을 만들지 않는다). 의뢰자 회사명은 회신 화면과 같은 규칙으로 가린 이름만
 */
export default async function TokenReplyPrint({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ back?: string }> }) {
  const { token } = await params;
  // 돌아갈 곳: 기관 포털 요청(/cro/r/<id>) 또는 회신 링크. 그 밖의 주소는 받지 않는다
  const raw = (await searchParams).back;
  const back = typeof raw === "string" && /^\/cro\/r\/[0-9a-f-]{36}$/i.test(raw) ? `${raw}/reply` : `/q/${token}/reply`;
  const got = await loadQuote(token, { ...(await viewerLoadOpts()), markOpened: false });
  if (!got) notFound();
  if (!got.joined || got.draft?.status !== "submitted") redirect(`/q/${token}/reply`);
  const { rfq, draft } = got;
  const rows = rfq.rows.map((r) => ({ row: r, it: draft.items.find((i) => i.seq === r.seq) }));
  const total = draft.items.reduce((a, it) => a + (it.avail !== "불가" && it.amount ? Number(it.amount) : 0), 0);
  const c = draft.common;
  const conds: [string, string][] = [
    ["견적 유효기간", c.validUntil ? `${c.validUntil.replaceAll("-", ". ")}까지` : "-"],
    ["착수 가능일", c.startDate ? c.startDate.replaceAll("-", ". ") : "-"],
    ["결제 조건", c.payTerms ? payTerms(c.payTerms) : "-"],
    ["보고서 언어", c.reportLang || "-"],
    ["시험물질 필요량", c.substanceQty || "-"],
    ["기본 포함", c.includes.length ? c.includes.join(", ") : "-"],
  ];
  return (
    <div className="rp">
      <div className="rp__bar noprint">
        <Link href={back} className="crumb"><Caret size={14} /> 회신</Link>
        <PrintButton />
      </div>
      <article className="rp__doc">
        <header className="rp__head">
          <h1>견적 회신</h1>
          <dl className="rp__meta">
            <div><dt>요청 번호</dt><dd className="tnum">{rfq.no}</dd></div>
            <div><dt>의뢰자</dt><dd>{rfq.client || "-"}</dd></div>
            <div><dt>회신 기관</dt><dd>{got.croName}</dd></div>
            <div><dt>회신 기한</dt><dd className="tnum">{md(rfq.replyBy)}</dd></div>
            <div><dt>출력일</dt><dd className="tnum">{todaySeoul().replaceAll("-", ". ")}</dd></div>
          </dl>
        </header>

        <table className="rp__tbl">
          <caption className="sr-only">시험별 회신, 단위 원, VAT 별도</caption>
          <thead><tr><th>시험</th><th>가능 여부</th><th className="r">금액 (원)</th><th className="r">기간</th></tr></thead>
          <tbody>
            {rows.map(({ row, it }) => (
              <tr key={row.seq}>
                <td>{row.name}{it?.reason ? <small>{it.reason}</small> : null}</td>
                <td>{it?.avail || "-"}</td>
                <td className="r tnum">{it && it.avail !== "불가" && it.amount ? num(it.amount) : "-"}</td>
                <td className="r tnum">{it && it.avail !== "불가" && it.weeks ? `${it.weeks}주` : "-"}</td>
              </tr>
            ))}
          </tbody>
          <tfoot><tr><th scope="row" colSpan={2}>견적 총액 (VAT 별도)</th><td className="r tnum">{num(total)}</td><td /></tr></tfoot>
        </table>

        <section className="rp__sec">
          <h2>거래 조건</h2>
          <dl className="rp__dl">{conds.map(([k, v]) => <div key={k}><dt>{k}</dt><dd className="tnum">{v}</dd></div>)}</dl>
        </section>
        {draft.note.trim() && (
          <section className="rp__sec">
            <h2>기관 메모</h2>
            <p className="rp__note">{draft.note}</p>
          </section>
        )}
        {draft.pdfName && <p className="rp__foot">첨부한 견적서 PDF: {draft.pdfName}</p>}
      </article>
    </div>
  );
}
