import { notFound, redirect } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { getInviteById } from "@/lib/data";
import { loadByInvite } from "@/lib/quote-load";
import { loadOptsFor } from "@/lib/concierge";
import { loadDetailForInvite } from "@/lib/detail-data";
import { DetailReply } from "@/components/cro/DetailReply";
import { docForInvite, loadDoc } from "@/lib/quote-doc-db";
import { replyLines } from "@/lib/quote-doc";
import { docNoText } from "@/lib/quote-revs";

export const dynamic = "force-dynamic";

/** 포털의 2차 견적 회신 (0042). 상세 견적 요청을 받은 기관만 연다 */
export default async function CroDetailReply({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ doc?: string }> }) {
  const s = await requireSession("cro");
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const inv = await getInviteById(id);
  if (!inv || (s.profile.role !== "admin" && inv.cro_org_id !== s.profile.cro_org_id)) notFound();
  const got = await loadByInvite(inv, { ...loadOptsFor(s.profile.role), markOpened: false });
  if (!got || !got.joined) notFound();
  const d = await loadDetailForInvite(inv.id, inv.rfq_id, got.rfq.rows);
  if (!d) redirect(`/cro/r/${id}`);
  // 1차 견적서를 견적서 툴로 만들었으면, 그 다음 판으로 2차 견적서를 쓴다. 이미 썼으면 그 금액으로 달라진 줄을 채운다
  const firstDoc = inv.cro_org_id ? await docForInvite(inv.cro_org_id, inv.id) : null;
  const second = inv.cro_org_id && (sp.doc || firstDoc) ? await loadDoc(inv.cro_org_id, sp.doc ?? firstDoc!.id) : null;
  const doc = second && second.head.inviteId === inv.id && (second.head.rev || second.head.id !== firstDoc?.id) ? { no: docNoText(second.head), lines: replyLines(second.data), force: !!sp.doc } : undefined;
  return <DetailReply token={inv.token} view={{ no: got.rfq.no, substance: got.rfq.substance, ...d }} backHref={`/cro/r/${id}`} operator={got.operator} firstDocId={firstDoc?.id} doc={doc} />;
}
