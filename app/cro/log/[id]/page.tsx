import { notFound } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { isUuid } from "@/lib/crm-shape";
import { PendingOrg } from "@/components/cro/PendingOrg";
import { VoiceRecordView } from "@/components/cro/crm/VoiceRecordView";
import { loadCtx } from "@/components/cro/crm/load";

export const dynamic = "force-dynamic";

/** 미팅 기록 · 녹음과 회의록 (시안 c-voice). 활동 목록의 "기록 열기", 캘린더의 끝난 미팅에서 온다 */
export default async function CroLogRecord({ params }: { params: Promise<{ id: string }> }) {
  const s = await requireSession("cro");
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const got = await loadCtx(s);
  if (!got) return <PendingOrg org={s.org} pendingOrg={s.pendingOrg} />;
  return <VoiceRecordView c={got.c} id={id} />;
}
