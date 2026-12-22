import { isUuid } from "@/lib/crm-shape";
import { notFound, redirect } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { dbReady, getInviteById } from "@/lib/data";
import { loadCatalog } from "@/lib/catalog-db";
import { createDocFromRequest, loadQuoteRates } from "@/lib/quote-doc-db";
import { loadAnalyses, loadBundles } from "@/lib/std-sheets-db";
import { rfqViewOf } from "@/lib/quote-load";
import { getSupabaseAdmin } from "@/lib/supabase";
import { PendingOrg } from "@/components/cro/PendingOrg";
import { DirectQuote } from "@/components/cro/quote/DirectQuote";
import type { Values } from "@/lib/rfq-schema";
import { canUse } from "@/lib/plans";
import { todaySeoul } from "@/lib/format";
import "@/components/cro/quote/check.css";

export const dynamic = "force-dynamic";

/**
 * 새 견적서.
 * ?invite=<초대 id> 면 그 단추 요청의 시험마다 가장 가까운 카탈로그 조건으로 채워 바로 편집 화면으로 보낸다 (이미 있으면 그것을 연다).
 * 아니면 고객사·시험·공통 조건을 골라 단추 밖 문의의 견적서를 만든다 (DirectQuote).
 */
export default async function NewDocPage({ searchParams }: { searchParams: Promise<{ invite?: string; company?: string; contact?: string; deal?: string }> }) {
  const s = await requireSession("cro");
  const org = s.org;
  if (!org || org.status !== "approved") return <PendingOrg org={org} pendingOrg={s.pendingOrg} />;
  const sp = await searchParams;
  if (sp.invite && dbReady()) {
    const inv = await getInviteById(sp.invite);
    if (!inv || inv.cro_org_id !== org.id) notFound();
    if (!inv.joined_at) redirect(`/cro/r/${inv.id}`);
    const sb = getSupabaseAdmin()!;
    const { data: r } = await sb.from("rfq_requests").select("*").eq("id", inv.rfq_id).maybeSingle();
    if (!r) notFound();
    const view = rfqViewOf(r, inv, [], false);
    const got = await createDocFromRequest(org.id, org.name, s.userId, { inviteId: inv.id, rfqNo: inv.rfq_no, substance: view.substance, rows: view.rows, payload: r.payload as Values });
    if (got.id) redirect(`/cro/docs/${got.id}/check`);
    return <div className="note note--err">{got.error || "견적서를 만들지 못했어요."}</div>;
  }
  const catalogP = dbReady() ? loadCatalog(org.id) : null;
  const [catalog, rates, sheets, bundles] = catalogP ? await Promise.all([catalogP, loadQuoteRates(org.id, catalogP), loadAnalyses(org.id), loadBundles(org.id)]) : [[], new Map(), {}, {}];
  // 고객사 화면의 "견적서 만들기" (0038)
  let crm: { companyId: string | null; contactId: string | null; client: string; dealId?: string | null } | null = null;
  const sbc = dbReady() ? getSupabaseAdmin() : null;
  // 안건 화면의 "견적서 만들기": 그 안건과 고객사·주 담당자에 묶는다
  if (sbc && sp.deal && isUuid(sp.deal)) {
    const { data: dl } = await sbc.from("cro_crm_deals").select("id, company_id, contact_ids").eq("id", sp.deal).eq("org_id", org.id).maybeSingle();
    if (dl) {
      const { data: co } = dl.company_id ? await sbc.from("cro_crm_companies").select("name").eq("id", dl.company_id).eq("org_id", org.id).maybeSingle() : { data: null };
      const first = Array.isArray(dl.contact_ids) && typeof dl.contact_ids[0] === "string" ? (dl.contact_ids[0] as string) : null;
      crm = { companyId: dl.company_id ?? null, contactId: first, client: co?.name ?? "", dealId: dl.id };
    }
  } else if (sbc && sp.company && isUuid(sp.company)) {
    const { data: co } = await sbc.from("cro_crm_companies").select("id, name").eq("id", sp.company).eq("org_id", org.id).maybeSingle();
    const { data: ct } = co && sp.contact && isUuid(sp.contact) ? await sbc.from("cro_crm_contacts").select("id").eq("id", sp.contact).eq("company_id", co.id).eq("org_id", org.id).maybeSingle() : { data: null };
    if (co) crm = { companyId: co.id, contactId: ct?.id ?? null, client: co.name };
  }
  // 고객 관리(Pro)를 쓰는 기관은 등록한 고객사·담당자 이름을 고를 수 있다
  const useCrm = sbc && canUse(org, "crm", todaySeoul());
  const [{ data: cos }, { data: cts }] = useCrm
    ? await Promise.all([sbc.from("cro_crm_companies").select("id, name").eq("org_id", org.id).order("name").limit(1000), sbc.from("cro_crm_contacts").select("id, name, company_id").eq("org_id", org.id).limit(3000)])
    : [{ data: null }, { data: null }];
  const companies = (cos ?? []).map((c) => ({ ...c, contacts: (cts ?? []).filter((x) => x.company_id === c.id).map((x) => ({ id: x.id, name: x.name })) }));
  return <DirectQuote crm={crm} companies={companies} catalog={catalog} sheets={sheets} bundles={bundles} rates={Object.fromEntries(rates)} readOnly={!!s.demo} />;
}
