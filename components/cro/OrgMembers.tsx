"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { ymd } from "@/lib/format";
import { withObj } from "@/lib/cro-due";
import { useConfirm } from "@/components/ui/ConfirmDialog";

type M = { id: string; name: string | null; email: string; phone: string | null; created_at: string; org_role?: string; last_seen?: string | null };

/**
 * 기관 담당자 목록. 대표 담당자(owner)에게만 합류 승인·거절과 내보내기 버튼이 보인다.
 * 내보내기와 거절은 확인 창에서 처리한다 (창 안에서 처리 중 · 실패).
 */
export function OrgMembers({ members, pending, isOwner, selfId }: { members: M[]; pending: M[]; isOwner: boolean; selfId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState("");
  // 구성원 · 연결 요청 탭 (시안 c-set-members · c-set-members-req). 연결 요청은 대표 담당자만
  const [tab, setTab] = useState<"members" | "pending">("members");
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

  const seen = (iso?: string | null) => {
    if (!iso) return "접속 기록 없음";
    const d = ymd(iso);
    return d === ymd(new Date().toISOString()) ? "오늘" : d.slice(5);
  };
  return (
    <div className="card card--pad om">
      <div className="rp-tabs om-tabs" role="tablist" aria-label="구성원">
        <button type="button" role="tab" aria-selected={tab === "members"} onClick={() => setTab("members")}>구성원 <span className="tnum">{members.length}</span></button>
        {isOwner && <button type="button" role="tab" aria-selected={tab === "pending"} onClick={() => setTab("pending")}>연결 요청 <span className="tnum">{pending.length}</span></button>}
      </div>
      {tab === "pending" && isOwner ? (
        pending.length ? (
          <div className="tbl-wrap">
            <table className="tbl tbl--stack om-tbl">
              <thead><tr><th>신청한 사람</th><th>신청일</th><th><span className="sr-only">처리</span></th></tr></thead>
              <tbody>
                {pending.map((m) => (
                  <tr key={m.id}>
                    <td><b>{m.name || "-"}</b><small>{m.email}{m.phone ? ` · ${m.phone}` : ""}</small></td>
                    <td className="tnum" data-label="신청일">{ymd(m.created_at)}</td>
                    <td className="om-acts">
                      <button type="button" className="b2 bsm" disabled={!!busy} onClick={() => reject(m)}>거절</button>
                      <button type="button" className="b1 bsm" disabled={!!busy} onClick={() => approve(m.id)}>{busy === m.id ? "연결하는 중" : "연결"}</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <p className="om-none">연결 요청이 없어요</p>
      ) : (
        <div className="tbl-wrap">
          <table className="tbl tbl--stack om-tbl">
            <thead><tr><th>구성원</th><th>표시</th><th>마지막 접속</th><th><span className="sr-only">관리</span></th></tr></thead>
            <tbody>
              {members.map((m) => (
                <tr key={m.id}>
                  <td><b>{m.name || "-"}</b><small>{m.email}{m.phone ? ` · ${m.phone}` : ""}</small></td>
                  <td data-label="표시">
                    {m.org_role === "owner" && <span className="pill pill--tint">대표</span>}
                    {m.id === selfId && <span className="pill pill--sf">나</span>}
                  </td>
                  <td className="tnum" data-label="마지막 접속">{seen(m.last_seen)}</td>
                  <td className="om-acts">
                    {isOwner && m.id !== selfId && m.org_role !== "owner" && <button type="button" className="btxt" onClick={() => remove(m)}>내보내기</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div style={{ padding: "10px 0 12px", fontSize: 13, color: "var(--muted)" }}>
        {isOwner ? "같은 기관명으로 CRO 가입을 신청하면 합류 신청으로 들어와요." : "기관 정보 수정과 담당자 관리는 대표 담당자가 해요."}
      </div>
      {msg && <p className={`note ${msg.ok ? "note--ok" : "note--err"}`} role="status" style={{ marginBottom: 12 }}>{msg.text}</p>}
    </div>
  );
}
