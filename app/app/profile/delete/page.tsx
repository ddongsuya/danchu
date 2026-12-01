import { requireSession } from "@/lib/auth";
import { DeleteAccount } from "@/components/app/DeleteAccount";
import "@/components/settings/settings.css";

export const dynamic = "force-dynamic";

/** 계정 삭제 화면 (주소로 바로 열 때 · 기관 · 운영자). 의뢰자 설정에서 누르면 창으로 뜬다 (app/app/@modal/(.)profile/delete) */
export default async function DeleteAccountPage() {
  const s = await requireSession();
  return (
    <div className="set stack" style={{ maxWidth: 640, gap: 14 }}>
      <h1>계정 삭제</h1>
      <DeleteAccount s={s} />
    </div>
  );
}
