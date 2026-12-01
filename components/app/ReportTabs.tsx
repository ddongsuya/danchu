"use client";

import { useState, useSyncExternalStore, type ReactNode } from "react";

const noop = () => () => {};

/** 비교 보고서의 부(部) 전환. 한 번에 한 부만 보여 준다 (휴대폰은 화면 전환식). */
export function ReportTabs({ tabs }: { tabs: { id: string; label: string; node: ReactNode }[] }) {
  // 고른 부를 주소(?tab=)에 남겨 새로고침·오류 화면에서도 같은 부를 안다 (오류 제목: app/app/r/[no]/compare/error.tsx)
  const fromUrl = useSyncExternalStore(noop, () => new URLSearchParams(window.location.search).get("tab"), () => null);
  const [picked, setCurRaw] = useState<string | null>(null);
  const cur = picked ?? (fromUrl && tabs.some((x) => x.id === fromUrl) ? fromUrl : tabs[0]?.id);
  const setCur = (id: string) => {
    setCurRaw(id);
    const u = new URL(window.location.href);
    if (id === tabs[0]?.id) u.searchParams.delete("tab"); else u.searchParams.set("tab", id);
    window.history.replaceState(window.history.state, "", u);
  };
  const on = tabs.find((t) => t.id === cur) ?? tabs[0];
  const move = (e: React.KeyboardEvent, i: number) => {
    const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!d) return;
    const next = tabs[(i + d + tabs.length) % tabs.length];
    setCur(next.id);
    document.getElementById(`rp-tab-${next.id}`)?.focus();
  };
  return (
    <>
      <div className="rp-tabs" role="tablist" aria-label="보고서 구성">
        {tabs.map((t, i) => (
          <button key={t.id} type="button" role="tab" id={`rp-tab-${t.id}`} aria-selected={t.id === on.id} aria-controls="rp-panel" tabIndex={t.id === on.id ? 0 : -1} onClick={() => setCur(t.id)} onKeyDown={(e) => move(e, i)}>
            {t.label}
          </button>
        ))}
      </div>
      <div className="rp-panel" role="tabpanel" id="rp-panel" aria-labelledby={`rp-tab-${on.id}`}>
        {on.node}
      </div>
    </>
  );
}
