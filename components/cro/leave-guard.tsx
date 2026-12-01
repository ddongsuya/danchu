"use client";

/**
 * 기관 화면의 나가기 확인과 연결 끊김 (시안 검토판 FORM leave · off). 회신 쓰기(ReplyForm)와 같은 문구.
 * - useLeaveGuard: 고친 내용이 있으면 화면 안 링크를 누를 때 확인 창, 새로고침·탭 닫기는 브라우저 경고.
 *   자동 저장 화면은 "작성 중인 {w}에서 나갈까요?" + 저장된 시각, 직접 저장 화면(savedAt 없음, manual)은 "저장하지 않고 나갈까요?"
 * - useOnline: 브라우저가 오프라인이면 false. 띠는 OfflineBan.
 */
import { useEffect, useRef, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { hm } from "@/lib/cro-due";
import { Ban } from "./CroStory";

export type LeaveOpts = { dirty: boolean; what: string; savedAt?: string | number | null; manual?: boolean; /** 저장된 곳을 다르게 알릴 때 (의뢰자 요청서: "… 이 브라우저에 임시 저장되어 있습니다.") */ savedNote?: string; /** 새로고침·탭 닫기 경고만 따로 정할 때. 없으면 dirty */ unloadDirty?: boolean };

/** 확인 창 문구 (테스트용으로 따로) */
export function leaveCopy({ what, savedAt, manual, savedNote }: Omit<LeaveOpts, "dirty">): { title: string; body: string; confirmLabel: string } {
  if (manual) return { title: "저장하지 않고 나갈까요?", body: "저장하지 않은 내용은 사라집니다.", confirmLabel: "저장하지 않고 나가기" };
  return { title: `작성 중인 ${what}에서 나갈까요?`, body: savedAt ? `${hm(savedAt)}까지 ${savedNote ?? "입력한 내용은 저장되어 있습니다."}` : "저장하지 않은 내용은 사라집니다.", confirmLabel: "나가기" };
}

export function useLeaveGuard(o: LeaveOpts) {
  const router = useRouter();
  const confirm = useConfirm();
  const ref = useRef(o);
  useEffect(() => { ref.current = o; });
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (ref.current.unloadDirty ?? ref.current.dirty) { e.preventDefault(); e.returnValue = ""; } };
    // 화면 안 링크: 같은 사이트 주소만 막고, 새 탭(⌘·Ctrl·Shift)과 내려받기는 그대로 둔다
    const click = (e: MouseEvent) => {
      if (!ref.current.dirty || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as HTMLElement | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || a.target === "_blank" || a.hasAttribute("download")) return;
      const url = new URL(a.href, location.href);
      if (url.origin !== location.origin || (url.pathname === location.pathname && url.search === location.search)) return;
      e.preventDefault();
      e.stopPropagation();
      const c = leaveCopy(ref.current);
      void confirm({ ...c, cancelLabel: "계속 작성" }).then((ok) => { if (ok) { ref.current = { ...ref.current, dirty: false }; router.push(url.pathname + url.search + url.hash); } });
    };
    window.addEventListener("beforeunload", warn);
    document.addEventListener("click", click, true);
    return () => { window.removeEventListener("beforeunload", warn); document.removeEventListener("click", click, true); };
  }, [confirm, router]);
}

const sub = (cb: () => void) => {
  window.addEventListener("online", cb);
  window.addEventListener("offline", cb);
  return () => { window.removeEventListener("online", cb); window.removeEventListener("offline", cb); };
};

/** 브라우저 연결 상태 (서버에서는 연결됨으로 본다) */
export function useOnline(): boolean {
  return useSyncExternalStore(sub, () => navigator.onLine, () => true);
}

/** 연결 끊김 띠: 저장이 멈춘 시각 뒤로 고친 내용은 저장 전이라고 알린다. 다시 연결을 누르면 onRetry */
export function OfflineBan({ savedAt, verb = "입력한", onRetry }: { savedAt?: string | number | null; verb?: string; onRetry: () => void }) {
  return (
    <Ban tone="bad" action={<button type="button" className="b2" onClick={onRetry}>다시 연결</button>}>
      연결이 끊겼어요. {savedAt ? `${hm(savedAt)} 뒤에 ${verb} 내용은 저장 전이에요.` : `${verb} 내용은 저장 전이에요.`}
    </Ban>
  );
}
