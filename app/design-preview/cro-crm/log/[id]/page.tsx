import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { VoiceRecordView } from "@/components/cro/crm/VoiceRecordView";
import { Frame } from "../../frame";
import { previewCtx, previewEnabled } from "../../fixtures";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "미팅 기록 검토 · 단추", robots: { index: false, follow: false } };

/** 미팅 기록 · 녹음과 회의록 (시안 c-voice) 검토용 */
export default async function CrmVoicePreview({ params }: { params: Promise<{ id: string }> }) {
  if (!previewEnabled()) notFound();
  const { id } = await params;
  return <Frame><VoiceRecordView c={previewCtx()} id={id} /></Frame>;
}
