"use client";
import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";

const FAIL = "계정을 삭제하지 못했어요. 계정은 그대로예요.";

/**
 * 계정 삭제 확인 (시안 v7 r-delete). "위 내용을 확인했습니다"를 골라야 버튼이 열린다.
 * 창으로 열렸으면 취소는 뒤로 가기(설정 화면이 그대로 남는다), 화면이면 설정으로 가는 링크.
 */
export function DeleteAccountForm({ back, modal = false, blocked = false }: { back: string; modal?: boolean; blocked?: boolean }) {
  const router = useRouter();
  const [ok, setOk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const cancel = modal
    ? <button type="button" className="b2" onClick={() => router.back()} disabled={busy}>{blocked ? "닫기" : "취소"}</button>
    : <Link href={back} className="b2" aria-disabled={busy || undefined}>취소</Link>;
  if (blocked) return cancel;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ok || busy) return;
    setBusy(true);
    setErr("");
    try {
      const r = await fetch("/api/account/delete", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ confirm: true }) });
      const d = (await r.json().catch(() => ({}))) as { error?: string };
      if (!r.ok) throw new Error(r.status < 500 && d.error ? d.error : FAIL);
      // 창 뒤 화면(설정)으로 돌아가지 않도록 기록을 바꿔 로그인으로 간다
      window.location.replace("/login?notice=deleted");
    } catch (e) {
      setErr(e instanceof Error && e.message !== "Failed to fetch" ? e.message : FAIL);
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="stack" style={{ gap: 12 }}>
      <label className="ix-dialog__chk">
        <input type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} disabled={busy} />
        위 내용을 확인했습니다
      </label>
      {err && <p role="alert" className="note note--err" style={{ margin: 0 }}>{err}</p>}
      <div className="ix-dialog__acts" style={{ marginTop: 4 }}>
        {cancel}
        <button type="submit" className={busy ? "b1 b1--danger is-loading" : "b1 b1--danger"} disabled={!ok || busy} aria-busy={busy || undefined}>{busy ? "삭제하는 중" : err ? "다시 삭제" : "계정 삭제"}</button>
      </div>
    </form>
  );
}
