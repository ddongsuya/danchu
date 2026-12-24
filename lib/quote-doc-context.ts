/** 견적서 화면 셋(편집·확인할 곳·질문)이 같이 쓰는 단추 요청 쪽 사정: 잠금, 돌아갈 회신 화면, 앞 견적서 */
import { getInviteById } from "./data";
import { detailCueOfInvite, loadDetailForInvite } from "./detail-data";
import type { DetailLine } from "./detail-quote";
import type { DocData, DocHead } from "./quote-doc";
import { docForInvite, docLock, loadDoc, loadRev } from "./quote-doc-db";
import { loadByInvite } from "./quote-load";
import { docNoText, type DocLock } from "./quote-revs";

export type DocContext = { lock: DocLock; replyHref: string | null; prev: { no: string; data: DocData } | null; asked: { lines: DetailLine[]; note: string } | null };

export async function docContext(orgId: string, head: DocHead): Promise<DocContext> {
  const inv = head.inviteId ? await getInviteById(head.inviteId) : null;
  const mine = inv && inv.cro_org_id === orgId ? inv : null;
  const reply = mine ? await loadByInvite(mine, { markOpened: false }).catch(() => null) : null;
  const replyClosed = !!reply && reply.draft?.status === "submitted" && (reply.closed || reply.locked);
  const lock = await docLock(orgId, head.id, { replyClosed });
  // 1차 회신이 닫힌 뒤의 견적서는 2차 회신에 붙는다
  const cue = mine && replyClosed ? await detailCueOfInvite(mine.id, mine.rfq_id, `/cro/r/${mine.id}`) : null;
  const detail = mine && reply && cue ? await loadDetailForInvite(mine.id, mine.rfq_id, reply.rfq.rows) : null;
  // 앞 견적서: 바로 앞 판, 예전에 복사해 만든 2차 견적서면 1차 견적서
  let prev: DocContext["prev"] = null;
  if (head.rev) {
    const r = await loadRev(orgId, head, head.rev - 1);
    if (r) prev = { no: docNoText(r.head), data: r.data };
  } else if (mine) {
    const first = await docForInvite(orgId, mine.id);
    const r = first && first.id !== head.id ? await loadDoc(orgId, first.id) : null;
    if (r) prev = { no: docNoText(r.head), data: r.data };
  }
  return {
    lock,
    replyHref: !head.inviteId ? null : cue?.open ? `${cue.href}?doc=${head.id}` : `/cro/r/${head.inviteId}/reply?doc=${head.id}`,
    prev,
    asked: detail && prev ? { lines: [...detail.changed, ...detail.added], note: detail.note ?? "" } : null,
  };
}
