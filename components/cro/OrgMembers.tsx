"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { mmdd, ymd } from "@/lib/format";
import { withObj } from "@/lib/cro-due";
import { useConfirm } from "@/components/ui/ConfirmDialog";

type M = { id: string; name: string | null; email: string; phone: string | null; created_at: string; org_role?: string; /** 마지막 접속 (auth.users.last_sign_in_at) */ last_seen_at?: string | null };

/**
 * 기관 담당자 목록. 대표 담당자(owner)에게만 합류 승인·거절과 내보내기 버튼이 보인다.
 * 내보내기와 거절은 확인 창에서 처리한다 (창 안에서 처리 중 · 실패).
 */
export function OrgMembers({ members, pending, isOwner, selfId }: { members: M[]; pending: M[]; isOwner: boolean; selfId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const confirm = useConfirm();

  const post = async (userId: string, action: "approve" | "reject" | "remove") => {
    const r = await fetch("/api/cro/org/members", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ userId, action }) }).catch(() => null);
    const d = (await r?.json().catch(() => ({}))) as { error?: string; message?: string } | undefined;
    return { ok: !!r?.ok, error: d?.error, message: d?.message };
  };
  const approve = async (userId: string) => {
    if (busy) return;
    setBusy(userId);
    setMsg(null);
    const r = await post(userId, "approve");
    setBusy("");
    setMsg(r.ok ? { ok: true, text: r.message || "연결했어요." } : { ok: false, text: r.error || "연결하지 못했어요." });
    if (r.ok) router.refresh();
  };
  // 내보내기 · 연결 거절은 되돌리기 어려워 확인 창에서 처리한다 (시안 검토판 c-set-members~out · c-set-members-req~rej)
  const remove = async (m: M) => {
    const ok = await confirm({
      title: `${withObj(m.name || m.email)} 내보낼까요?`,
      body: `내보내면 ${m.email} 계정은 이 기관의 요청과 견적서를 볼 수 없습니다.`,
      confirmLabel: "내보내기 확정",
      pendingLabel: "내보내는 중",
      retryLabel: "다시 내보내기",
      danger: true,
      action: async () => { if (!(await post(m.id, "remove")).ok) throw new Error("구성원을 내보내지 못했어요. 구성원은 그대로예요."); },
    });
    if (ok) router.refresh();
  };
  const reject = async (m: M) => {
    const ok = await confirm({
      title: "연결 요청을 거절할까요?",
      body: `거절하면 ${m.email}에 거절 결과를 알립니다.`,
      confirmLabel: "거절",
      pendingLabel: "거절하는 중",
      retryLabel: "다시 거절",
      danger: true,
      action: async () => { if (!(await post(m.id, "reject")).ok) throw new Error("연결 요청을 거절하지 못했어요. 요청은 그대로예요."); },
    });
    if (ok) router.refresh();
  };

  const [tab, setTab] = useState<"members" | "requests">("members");
  const today = ymd(new Date().toISOString());
  const seen = (m: M) => (!m.last_seen_at ? "-" : ymd(m.last_seen_at) === today ? "오늘" : mmdd(m.last_seen_at));

  // 구성원 · 연결 요청 두 탭과 표 (시안 c-set-members · c-set-members-req). 연결 요청은 대표 담당자에게만 보인다
  return (
    <div className="card card--pad stack om" style={{ gap: 12 }}>
      {isOwner && (
        <div className="seg" role="group" aria-label="구성원 보기">
          <button type="button" aria-pressed={tab === "members"} onClick={() => setTab("members")}>구성원 <span className="tnum">{members.length}</span></button>
          <button type="button" aria-pressed={tab === "requests"} onClick={() => setTab("requests")}>연결 요청 <span className="tnum">{pending.length}</span></button>
        </div>
      )}
      {tab === "members" || !isOwner ? (
        <div className="tbl-wrap">
          <table className="tbl tbl--stack om__tb">
            <thead><tr><th>구성원</th><th>표시</th><th>마지막 접속</th><th><span className="sr-only">내보내기</span></th></tr></thead>
            <tbody>
              {members.map((m) => (
                <tr key={m.id}>
                  <td data-label="구성원"><b style={{ fontWeight: 600 }}>{m.name || "-"}</b> · {m.email}</td>
                  <td data-label="표시">
                    {m.org_role === "owner" && <span className="pill pill--tint">대표</span>}
                    {m.id === selfId && <span className="pill pill--sf" style={{ marginLeft: 6 }}>나</span>}
                  </td>
                  <td data-label="마지막 접속" className="tnum">{seen(m)}</td>
                  <td className="r">{isOwner && m.id !== selfId && m.org_role !== "owner" && <button type="button" className="btxt" onClick={() => remove(m)}>내보내기</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : pending.length === 0 ? (
        <div className="empty ix-state" data-kind="first"><b>연결 요청이 없어요</b></div>
      ) : (
        <div className="tbl-wrap">
          <table className="tbl tbl--stack om__tb">
            <thead><tr><th>이메일</th><th>요청일</th><th colSpan={2}><span className="sr-only">처리</span></th></tr></thead>
            <tbody>
              {pending.map((m) => (
                <tr key={m.id}>
                  <td data-label="이메일">{m.email}{m.name ? ` · ${m.name}` : ""}</td>
                  <td data-label="요청일" className="tnum">{mmdd(m.created_at)}</td>
                  <td className="r"><button type="button" className="b2 bsm" disabled={!!busy} onClick={() => reject(m)}>거절</button></td>
                  <td className="r"><button type="button" className="b1 bsm" disabled={!!busy} onClick={() => approve(m.id)}>{busy === m.id ? "연결하는 중" : "연결"}</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {!isOwner && <p className="fld__help">기관 정보 수정과 구성원 관리는 대표 담당자가 해요.</p>}
      {msg && <p className={`note ${msg.ok ? "note--ok" : "note--err"}`} role="status">{msg.text}</p>}
    </div>
  );
}
