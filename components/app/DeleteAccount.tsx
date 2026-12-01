import Link from "next/link";
import type { Session } from "@/lib/auth";
import { dbReady } from "@/lib/data";
import { getSupabaseAdmin } from "@/lib/supabase";
import { CONTRACT_STATUSES, OPEN_STATUSES } from "@/lib/account";
import { DeleteAccountForm } from "@/components/app/DeleteAccountForm";

/**
 * 계정 삭제 내용 (시안 v7 r-delete · c-set-security~del). 결과 한 문장, 지워지는 것과 남는 것, 확인 칸 순서.
 * 의뢰자 쪽은 설정 위에 뜨는 창(app/app/@modal/(.)profile/delete), 주소로 바로 열거나 기관이면 화면(app/app/profile/delete).
 * 운영자 계정과 계약 진행 중인 의뢰자는 여기서 막는다 (API 도 같은 규칙).
 */
export async function DeleteAccount({ s, modal = false }: { s: Session; modal?: boolean }) {
  const cro = s.profile.role === "cro";
  const back = cro ? "/cro/profile/security" : s.profile.role === "admin" ? "/admin/profile" : "/app/profile/account";
  const isAdmin = s.profile.role === "admin";

  let open = 0;
  let contracting: string[] = [];
  if (dbReady() && !isAdmin) {
    const sb = getSupabaseAdmin()!;
    const { data } = await sb.from("rfq_requests").select("rfq_no, status").eq("user_id", s.userId);
    open = (data ?? []).filter((r) => (OPEN_STATUSES as readonly string[]).includes(r.status)).length;
    contracting = (data ?? []).filter((r) => (CONTRACT_STATUSES as readonly string[]).includes(r.status)).map((r) => r.rfq_no);
  }
  const blocked = isAdmin || contracting.length > 0;

  return (
    <>
      <p style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>삭제하면 복구할 수 없습니다</p>
      <ul className="ix-dialog__list" style={modal ? undefined : { margin: 0, paddingLeft: 18, fontSize: 14, lineHeight: 1.7, color: "var(--muted)" }}>
        <li>{cro ? "이 기관의 요청과 견적서를 더 볼 수 없어요." : "요청서와 비교 보고서를 더 볼 수 없어요."} 계정, 프로필, 알림은 바로 지워져요.</li>
        <li>보낸 요청서에서 담당자 이름·이메일·전화·접속 기록이 지워져요. 회사명과 시험 내용은 회신 기관의 기록 근거로 남아요.</li>
        <li>기관을 선정하지 않은 요청의 첨부파일은 지워져요. 선정한 요청의 첨부는 계약 근거로 보관해요.</li>
        {cro ? <li>기관과 다른 담당자의 정보는 그대로예요. 기관이 제출한 견적은 기관 기록으로 남아요.</li> : null}
      </ul>
      {open > 0 && !blocked && <p className="note note--warn" style={{ fontSize: 14, margin: 0 }}>진행 중인 요청 {open}건이 취소되고 회신 중인 기관에 안내돼요.</p>}
      {contracting.length > 0 && (
        <p className="note note--warn" style={{ fontSize: 14, margin: 0 }}>
          {/* .note 는 가로 배치(flex)라 글과 링크를 한 덩어리로 묶지 않으면 두 열로 갈라진다 */}
          <span>기관을 선정한 요청({contracting.join(", ")})이 진행 중이라 지금은 삭제할 수 없어요. 계약이 끝나거나 운영자가 종료 처리한 뒤 다시 시도해 주세요. 문의: <a href="mailto:support@danchu.kr">support@danchu.kr</a></span>
        </p>
      )}
      {isAdmin && <p className="note note--warn" style={{ fontSize: 14, margin: 0 }}>운영자 계정은 삭제할 수 없어요. 먼저 다른 운영자에게 역할 변경을 요청해 주세요.</p>}
      {blocked ? (
        <div className={modal ? "ix-dialog__acts" : undefined}>{modal ? <DeleteAccountForm back={back} modal blocked /> : <Link href={back} className="b2">돌아가기</Link>}</div>
      ) : (
        <DeleteAccountForm back={back} modal={modal} />
      )}
    </>
  );
}
