"use client";
import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { X } from "@phosphor-icons/react";

/**
 * 주소가 있는 창 (시안 v7 r-support · r-delete). 다른 화면에서 링크로 열면 그 화면 위에 뜨고(가로챈 경로 app/app/@modal),
 * 주소로 바로 열면 같은 내용이 화면으로 열린다. 닫기·Esc·바깥 누르기는 모두 뒤로 가기라 연 화면이 그대로 남는다.
 */
export function RouteModal({ title, children }: { title: string; children: React.ReactNode }) {
  const router = useRouter();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);
  const close = () => router.back();
  return (
    <dialog
      ref={ref}
      className="ix-dialog ix-dialog--form"
      aria-labelledby="route-modal-title"
      onCancel={(e) => { e.preventDefault(); close(); }}
      onClick={(e) => { if (e.target === e.currentTarget) close(); }}
    >
      <div className="ix-dialog__in">
        <div className="ix-dialog__hd">
          <h2 id="route-modal-title" className="ix-dialog__title">{title}</h2>
          <button type="button" className="ix-dialog__x" aria-label="닫기" onClick={close}><X size={18} aria-hidden="true" /></button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
