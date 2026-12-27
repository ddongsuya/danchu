import Link from "next/link";
import { notFound } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { dbReady } from "@/lib/data";
import { loadDoc, loadRev, loadStyle } from "@/lib/quote-doc-db";
import { docNoText } from "@/lib/quote-revs";
import { featureError } from "@/lib/plan-usage";
import { DocPages } from "@/components/cro/quote/DocPages";
import { PrintButton } from "@/components/cro/PrintButton";
import "@/components/cro/quote/quote.css";

export const dynamic = "force-dynamic";

/** 견적서 PDF 저장 화면. 인쇄 대화상자에서 "PDF로 저장"을 고른다 (메뉴는 인쇄에서 숨는다, quote.css @media print) */
export default async function DocPrint({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ rev?: string }> }) {
  const s = await requireSession("cro");
  if (!s.org || !dbReady()) notFound();
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const cur = await loadDoc(s.org.id, id);
  if (!cur) notFound();
  // ?rev=N 이면 지난 판 (판 기록에서 연다)
  const want = sp.rev !== undefined && /^\d{1,2}$/.test(sp.rev) ? Number(sp.rev) : null;
  const got = want !== null && want < (cur.head.rev ?? 0) ? await loadRev(s.org.id, cur.head, want) : cur;
  if (!got) notFound();
  const q = got === cur ? "" : `?rev=${got.head.rev ?? 0}`;
  const style = await loadStyle(s.org.id, s.org.name);
  // 판 고르기는 Pro(branding). 잠겨 있으면 단추 기본 판으로
  const lock = !!featureError(s.org, "branding");
  return (
    <div className="qprint">
      <div className="ph noprint">
        <div>
          <Link href={`/cro/docs/${id}${q}`} className="crumb">견적서 편집으로</Link>
          <h1>{docNoText(got.head)} PDF</h1>
          <p>인쇄 창에서 대상을 &quot;PDF로 저장&quot;으로 골라 주세요. 용지 A4, 여백 없음이면 화면과 같아요.</p>
        </div>
        <div className="ph__actions">
          <a className="b2 bsm" href={`/api/cro/docs/${id}/xlsx${q}`}>엑셀</a>
          <PrintButton />
        </div>
      </div>
      <DocPages head={got.head} data={lock ? { ...got.data, layout: null } : got.data} style={lock ? { ...style, layout: "basic" } : style} />
    </div>
  );
}
