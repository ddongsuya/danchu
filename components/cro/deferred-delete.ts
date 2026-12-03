"use client";

import type { ShowToast } from "@/components/ui/Toast";
import { TOAST_LONG_MS } from "@/components/ui/toast-queue";

/**
 * 삭제는 화면에서 바로 빼고 토스트에 되돌리기 (시안 검토판 D.undo · c-docs del · c-prices del).
 * 되돌리기를 누르지 않으면 토스트가 사라질 때 send() 로 실제로 지운다. 그 사이 탭을 닫으면 pagehide 에서 keepalive 로 보낸다.
 * 서버에 되살리기 길이 없어도 쓸 수 있다: 지우기 전까지는 서버에 그대로 있다.
 * ponytail: 토스트에 마우스를 올려 오래 멈추면 지운 뒤에 되돌리기를 누를 수 있다. 그때 onUndo 는 부르지 않고 onFail 로 알린다.
 */
export function deferredDelete(o: {
  toast: ShowToast;
  message: string;
  /** 실제 지우기. keepalive 는 탭을 닫을 때만 true */
  send: (keepalive: boolean) => Promise<boolean>;
  onUndo: () => void;
  onDone?: () => void;
  onFail: (afterUndo: boolean) => void;
}): void {
  let state: "pending" | "undone" | "sent" = "pending";
  const flush = () => {
    if (state !== "pending") return;
    state = "sent";
    void o.send(true).catch(() => false);
  };
  const timer = window.setTimeout(() => {
    window.removeEventListener("pagehide", flush);
    if (state !== "pending") return;
    state = "sent";
    void o.send(false).then((ok) => (ok ? o.onDone?.() : o.onFail(false)), () => o.onFail(false));
  }, TOAST_LONG_MS + 300);
  window.addEventListener("pagehide", flush);
  o.toast(o.message, {
    action: {
      label: "되돌리기",
      onClick: () => {
        if (state === "sent") return o.onFail(true);
        state = "undone";
        window.clearTimeout(timer);
        window.removeEventListener("pagehide", flush);
        o.onUndo();
      },
    },
  });
}
