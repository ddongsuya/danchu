import Link from "next/link";
import { requireSession } from "@/lib/auth";
import { getInviteById } from "@/lib/data";
import { loadByInvite } from "@/lib/quote-load";
import { loadOptsFor } from "@/lib/concierge";
import { RequestView } from "@/components/cro/RequestView";
import { Crumb } from "@/components/app/ui";
import { detailCueOfInvite } from "@/lib/detail-data";
import { qnaCounts } from "@/lib/qna-data";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";

export const dynamic = "force-dynamic";

/** 포털 요청 화면. 참여 전 요약·참여 결정과 참여 뒤 요청서 전체는 /q 와 같다 (RequestView). 불참·참여 철회는 확인 창에서 처리한다 */
export default async function CroRequest({ params }: { params: Promise<{ id: string }> }) {
  const s = await requireSession("cro");
  const { id } = await params;
  // 없는 요청은 본문 자리에 한 문장 (시안 c-r gone), 못 불러오면 오류와 다시 불러오기 (c-r err). 다른 기관의 요청도 없는 요청으로 보인다
  const gone = (
    <>
      <Crumb href="/cro/requests" label="받은 요청" />
      <EmptyState kind="first" title="요청을 찾을 수 없어요" action={<Link href="/cro/requests" className="b2 bsm">받은 요청</Link>}>
        삭제됐거나 주소가 바뀌었어요.
      </EmptyState>
    </>
  );
  let loaded;
  try {
    const inv = await getInviteById(id);
    if (!inv || (s.profile.role !== "admin" && inv.cro_org_id !== s.profile.cro_org_id)) return gone;
    const got = await loadByInvite(inv, loadOptsFor(s.profile.role));
    if (!got) return gone;
    const detail = got.joined ? await detailCueOfInvite(inv.id, inv.rfq_id, `/cro/r/${id}`) : null;
    const qna = got.joined && !got.withdrawn ? { href: `/cro/r/${id}/qna`, ...(await qnaCounts(inv.rfq_id, inv.id)) } : null;
    loaded = { got, detail, qna };
  } catch {
    return (
      <>
        <Crumb href="/cro/requests" label="받은 요청" />
        <ErrorState title="요청을 불러오지 못했어요" />
      </>
    );
  }
  const { got, detail, qna } = loaded;
  return (
    <>
      <Crumb href={`/cro/requests?sel=${id}`} label="받은 요청" />
      <RequestView got={got} replyHref={`/cro/r/${id}/reply`} afterWithdrawHref="/cro/requests" afterDeclineHref="/cro/requests" detail={detail} qna={qna} portal />
    </>
  );
}
