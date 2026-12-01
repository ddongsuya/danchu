"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/ui/Toast";
import { mmdd } from "@/lib/format";
import type { TrashRow } from "@/lib/quote-doc-db";

/** 지운 견적서 (0053). 지운 지 30일이 안 된 것만 보이고, 되살리면 같은 번호로 목록에 돌아간다 */
export function DocTrash({ rows }: { rows: TrashRow[] }) {
  const router = useRouter();
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const restore = async (r: TrashRow) => {
    if (busy) return;
    setBusy(r.id);
    const res = await fetch(`/api/cro/docs/${r.id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "restore" }) }).catch(() => null);
    const d = (await res?.json().catch(() => ({}))) as { error?: string } | undefined;
    setBusy(null);
    if (!res?.ok) return toast(d?.error || "견적서를 되살리지 못했어요. 잠시 뒤 다시 시도해 주세요.", { tone: "error" });
    toast(`${r.docNo}을 되살렸어요`);
    router.refresh();
  };
  return (
    <div className="card tbl-wrap">
      <table className="tbl tbl--stack qlist">
        <thead><tr><th>견적번호</th><th>견적서</th><th>삭제일</th><th>지워지는 날</th><th><span className="sr-only">되살리기</span></th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td data-label="견적번호" className="tnum">{r.docNo}</td>
              <td data-label="견적서">{r.title || "견적서"}</td>
              <td data-label="삭제일" className="tnum">{mmdd(r.deletedAt)}</td>
              <td data-label="지워지는 날" className="tnum">{mmdd(new Date(new Date(r.deletedAt).getTime() + 30 * 86_400_000).toISOString())}</td>
              <td className="r">
                <button type="button" className="b2 bsm" disabled={!!busy} aria-busy={busy === r.id || undefined} onClick={() => void restore(r)}>
                  {busy === r.id ? "되살리는 중" : "되살리기"}
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** 목록 위 링크: 지운 견적서가 있을 때만 */
export function TrashLink({ count, on }: { count: number; on: boolean }) {
  if (!count && !on) return null;
  return on ? <Link href="/cro/docs" className="b2 bsm">견적서 목록</Link> : <Link href="/cro/docs?view=trash" className="b2 bsm">지운 견적서 {count}</Link>;
}
