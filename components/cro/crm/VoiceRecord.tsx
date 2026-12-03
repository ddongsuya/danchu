"use client";

/**
 * 미팅 기록 · 녹음과 회의록 (시안 c-voice). 녹음은 듣기와 삭제만, 회의록은 사람이 적는다(기록 본문 body).
 * 녹음을 글로 옮기는 기능(전사)은 없다 (시안 c-voice-proc 는 신규라 만들지 않음).
 * 상태: 녹음 삭제 확인창·처리 중·실패, 연결 끊김 띠, 나가기 확인, 저장 토스트.
 */
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Microphone } from "@phosphor-icons/react";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { useToast } from "@/components/ui/Toast";
import { Button } from "@/components/ui/Button";
import { CRM_FILE_MAX, displayName, sizeLabel } from "@/lib/crm-files";
import { hm } from "@/lib/cro-due";
import type { CrmFile } from "@/lib/crm-shape";
import { OfflineBan, useLeaveGuard, useOnline } from "@/components/cro/leave-guard";
import { playHref } from "./files-ui";

type Props = { activityId: string; audios: CrmFile[]; body: string; savedAt: string; links?: React.ReactNode; todo?: React.ReactNode };

export function VoiceRecord({ activityId, audios, body, savedAt: saved0, links, todo }: Props) {
  const router = useRouter();
  const confirm = useConfirm();
  const toast = useToast();
  const online = useOnline();
  const [text, setText] = useState(body);
  const [base, setBase] = useState(body);
  const [savedAt, setSavedAt] = useState(saved0);
  const [failed, setFailed] = useState(false);
  const [err, setErr] = useState("");
  const dirty = text !== base;
  useLeaveGuard({ dirty, what: "회의록", savedAt });

  async function save() {
    setErr("");
    try {
      const r = await fetch("/api/cro/crm/activities", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: activityId, body: text }) });
      const j = (await r.json().catch(() => ({}))) as { error?: string };
      if (!r.ok) { setErr(j.error || (r.status === 403 ? "저장할 권한이 없어요. 미리보기에서는 저장되지 않아요." : "회의록을 저장하지 못했어요. 입력한 내용은 그대로 있어요.")); return; }
      setBase(text);
      setFailed(false);
      setSavedAt(new Date().toISOString());
      toast("회의록을 저장했어요");
      router.refresh();
    } catch {
      setFailed(true);
    }
  }

  async function removeAudio(f: CrmFile) {
    await confirm({
      title: "녹음 파일을 삭제할까요?",
      body: "삭제하면 녹음 파일은 복구할 수 없고, 저장한 회의록은 남습니다.",
      confirmLabel: "삭제",
      danger: true,
      pendingLabel: "삭제하는 중",
      retryLabel: "다시 삭제",
      action: async () => {
        const r = await fetch("/api/cro/crm/files", { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ activity_id: activityId, path: f.path }) }).catch(() => null);
        if (!r?.ok) throw new Error("녹음 파일을 삭제하지 못했어요. 파일은 그대로예요.");
        router.refresh();
      },
    });
  }

  return (
    <>
      {(failed || (!online && dirty)) && <OfflineBan savedAt={savedAt} verb="고친" onRetry={save} />}
      <div className="cx-vr">
        <div className="cx-vr__l">
          <section className="cx-panel" aria-labelledby="vr-rec">
            <h2 id="vr-rec">녹음</h2>
            {audios.length ? (
              <ul className="cx-vr__files">
                {audios.map((f) => (
                  <li key={f.path}>
                    <span className="cx-vr__f"><Microphone size={15} aria-hidden="true" /><span className="cx-files__n">{displayName(f.name)}</span><span className="cx-files__s tnum">{sizeLabel(f.size)}</span></span>
                    <audio controls preload="none" src={playHref(activityId, f.path)} aria-label={`${displayName(f.name)} 녹음 듣기`} />
                    <button type="button" className="crm-lk cx-vr__del" onClick={() => void removeAudio(f)}>녹음 파일 삭제</button>
                  </li>
                ))}
              </ul>
            ) : <p className="cx-none">녹음 파일이 없어요</p>}
            <p className="cx-cap">기록 첨부 · 파일당 {Math.round(CRM_FILE_MAX / 1024 / 1024)}MB 이하</p>
          </section>
          {links}
        </div>
        <section className="cx-panel cx-vr__min" aria-labelledby="vr-min">
          <h2 id="vr-min"><label htmlFor="vr-body">회의록</label></h2>
          <textarea id="vr-body" className="ta" rows={12} value={text} maxLength={20000} onChange={(e) => setText(e.target.value)} />
          {err && <p className="crm-err" role="alert">{err}</p>}
          <div className="cx-vr__bar">
            <span className="cx-muted cx-small tnum" role="status">{failed ? "저장 멈춤" : dirty ? "" : `저장됨 ${hm(savedAt)}`}</span>
            <Button className="b1 bsm" disabled={!dirty} onClick={save}>회의록 저장</Button>
          </div>
          {todo}
        </section>
      </div>
    </>
  );
}
