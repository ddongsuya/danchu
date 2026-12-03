import { requireSession } from "@/lib/auth";
import { dbReady, listRequestsForUser } from "@/lib/data";
import { getSupabaseAdmin } from "@/lib/supabase";
import { SupportForm } from "@/components/SupportForm";
import "@/components/settings/settings.css";

export const dynamic = "force-dynamic";

export default async function Support({ searchParams }: { searchParams: Promise<{ rfq?: string; type?: string }> }) {
  const { rfq, type } = await searchParams;
  const s = await requireSession();
  const reqs = dbReady() && s.profile.role === "requester" ? await listRequestsForUser(s.userId).catch(() => []) : await croRequest(s.profile.cro_org_id, rfq);
  return (
    <>
      <div className="ph">
        <div>
          <h1>문의하기</h1>
        </div>
      </div>
      <SupportForm initialRfq={rfq} initialType={type} email={s.email} requests={reqs.map((r) => ({ no: r.rfq_no, substance: r.substance }))} />
    </>
  );
}

/** 기관이 요청 화면에서 연 문의 (예: CDA 서명 요청): 그 기관이 안내받은 요청이면 요청 번호를 붙인다. 시험물질 이름은 넘기지 않는다 */
async function croRequest(orgId: string | null | undefined, no: string | undefined): Promise<{ rfq_no: string; substance: string }[]> {
  if (!dbReady() || !orgId || !no || !/^[A-Z]{2}-\d{4}-\d{3,6}$/.test(no)) return [];
  const sb = getSupabaseAdmin();
  const { data } = sb ? await sb.from("rfq_invites").select("rfq_no").eq("cro_org_id", orgId).eq("rfq_no", no).limit(1).maybeSingle() : { data: null };
  return data ? [{ rfq_no: data.rfq_no, substance: "" }] : [];
}
