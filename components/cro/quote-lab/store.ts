"use client";

import { useCallback, useState } from "react";
import { buildDraft, parseDraft, type Draft, type StdTest } from "@/lib/quote-lab/engine";
import type { Scenario } from "@/lib/quote-lab/situations";

/** 보낸 견적 한 건 (의뢰자 화면은 이 초안 그대로 다시 계산해서 보여 준다) */
export type Sent = { no: string; draft: Draft; list: StdTest[]; saved: string[] };
/** 한 상황의 화면 상태. 그 기기의 localStorage 에만 남는다 */
export type LabState = { list: StdTest[]; draft: Draft; sent: Sent[]; done: boolean };

const KEY = (sid: string) => `danchu-quote-lab:v1:${sid}`;
const MARKS = "danchu-quote-lab:marks";

export const freshState = (sc: Scenario): LabState => ({ list: sc.list, draft: buildDraft(sc.request, sc.list), sent: [], done: false });

function read(sid: string): LabState | null {
  try {
    const o = JSON.parse(localStorage.getItem(KEY(sid)) || "null") as LabState | null;
    if (!o || !Array.isArray(o.list) || !Array.isArray(o.sent)) return null;
    const draft = parseDraft(JSON.stringify(o.draft));
    if (!draft) return null;
    const sent = o.sent.flatMap((s) => {
      const d = parseDraft(JSON.stringify(s?.draft));
      return d && typeof s.no === "string" && Array.isArray(s.list) ? [{ no: s.no, draft: d, list: s.list, saved: Array.isArray(s.saved) ? s.saved : [] }] : [];
    });
    return { list: o.list, draft, sent, done: !!o.done };
  } catch {
    return null;
  }
}

/** 상황 하나의 상태. 바꿀 때마다 그 기기에 저장해서 새로고침해도 남는다 (F2) */
export function useLab(sid: string, sc: Scenario) {
  // 이 화면은 브라우저에서만 그린다 (LabClient). 그래서 처음 상태를 바로 저장소에서 읽는다
  const [state, setState] = useState<LabState>(() => read(sid) ?? freshState(sc));
  const update = useCallback(
    (f: (s: LabState) => LabState) =>
      setState((prev) => {
        const next = f(prev);
        try { localStorage.setItem(KEY(sid), JSON.stringify(next)); } catch { /* 저장소를 못 쓰면 화면에만 둔다 */ }
        return next;
      }),
    [sid],
  );
  const reset = useCallback(() => {
    try { localStorage.removeItem(KEY(sid)); } catch { /* 넘어간다 */ }
    setState(freshState(sc));
  }, [sid, sc]);
  return { state, update, reset };
}

export type Mark = { mark: "ok" | "bad" | null; memo: string };
export type Marks = Record<string, Mark>;

/** 상황마다 맞음, 이상함 표시와 메모 (그 기기에만 남는다) */
export function useMarks() {
  const [marks, setMarks] = useState<Marks>(() => {
    try { return JSON.parse(localStorage.getItem(MARKS) || "{}") as Marks; } catch { return {}; }
  });
  const setMark = useCallback((sid: string, patch: Partial<Mark>) => {
    setMarks((prev) => {
      const next = { ...prev, [sid]: { ...(prev[sid] ?? { mark: null, memo: "" }), ...patch } };
      try { localStorage.setItem(MARKS, JSON.stringify(next)); } catch { /* 넘어간다 */ }
      return next;
    });
  }, []);
  return { marks, setMark };
}
