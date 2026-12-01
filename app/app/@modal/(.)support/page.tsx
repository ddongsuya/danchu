import { requireSession } from "@/lib/auth";
import { dbReady, listRequestsForUser } from "@/lib/data";
import { SupportForm } from "@/components/SupportForm";
import { RouteModal } from "@/components/ui/RouteModal";

/** 문의하기 창 (시안 v7 r-support). 다른 화면의 링크로 열 때 그 화면 위에 뜬다. 주소로 바로 열면 app/app/support */
export default async function SupportModal({ searchParams }: { searchParams: Promise<{ rfq?: string; type?: string }> }) {
  const { rfq, type } = await searchParams;
  const s = await requireSession();
  const reqs = dbReady() && s.profile.role === "requester" ? await listRequestsForUser(s.userId) : [];
  return (
    <RouteModal title="문의하기">
      <SupportForm modal initialRfq={rfq} initialType={type} email={s.email} requests={reqs.map((r) => ({ no: r.rfq_no, substance: r.substance }))} />
    </RouteModal>
  );
}
