import { requireSession } from "@/lib/auth";
import { DeleteAccount } from "@/components/app/DeleteAccount";
import { RouteModal } from "@/components/ui/RouteModal";

/** 계정 삭제 창 (시안 v7 r-delete). 설정 · 계정에서 "삭제"를 누르면 그 화면 위에 뜬다 */
export default async function DeleteAccountModal() {
  const s = await requireSession();
  return (
    <RouteModal title="계정 삭제">
      <DeleteAccount s={s} modal />
    </RouteModal>
  );
}
