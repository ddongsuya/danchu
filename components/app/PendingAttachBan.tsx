"use client";

import { useSyncExternalStore } from "react";
import Link from "next/link";
import { loadDraft } from "@/components/app/AppState";
import { Ban } from "@/components/cro/CroStory";

const noop = () => () => {};

/**
 * 홈 첨부 실패 띠 (시안 r-home attfail): 접수는 됐는데 첨부를 덜 올린 요청서가 이 브라우저에 남아 있으면 요청 화면 밖에서도 알린다.
 * 참여 안내는 첨부가 모두 올라간 뒤(또는 "지금 첨부로 보내기") 시작한다.
 */
export function PendingAttachBan({ userId }: { userId: string }) {
  const no = useSyncExternalStore(noop, () => loadDraft(userId)?.pendingNo ?? null, () => null);
  if (!no) return null;
  return (
    <Ban action={<Link className="b2 bsm" href={`/app/r/${no}`}>요청 보기</Link>}>
      요청서 {no}를 접수했어요. 첨부가 모두 올라가면 참여 안내를 보내요.
    </Ban>
  );
}
