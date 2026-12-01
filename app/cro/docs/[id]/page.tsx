import { notFound } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { dbReady } from "@/lib/data";
import { loadCatalog } from "@/lib/catalog-db";
import { loadDoc, loadQuoteRates, loadStyle } from "@/lib/quote-doc-db";
import { featureError } from "@/lib/plan-usage";
import { PendingOrg } from "@/components/cro/PendingOrg";
import { DocEditor } from "@/components/cro/quote/DocEditor";
import { getInviteById } from "@/lib/data";
import { loadByInvite } from "@/lib/quote-load";
import "@/components/cro/quote/quote.css";

export const dynamic = "force-dynamic";

export default async function DocPage({ params }: { params: Promise<{ id: string }> }) {
  const s = await requireSession("cro");
  const org = s.org;
  if (!org || org.status !== "approved") return <PendingOrg org={org} pendingOrg={s.pendingOrg} />;
  if (!dbReady()) notFound();
  const { id } = await params;
  const catalogP = loadCatalog(org.id);
  const [got, catalog, rates, style] = await Promise.all([loadDoc(org.id, id), catalogP, loadQuoteRates(org.id, catalogP), loadStyle(org.id, org.name)]);
  if (!got) notFound();
  // 판 고르기는 Pro(branding). 잠겨 있으면 단추 기본 판으로
  const lock = !!featureError(org, "branding");
  const replyHref = got.head.inviteId ? `/cro/r/${got.head.inviteId}/reply?doc=${got.head.id}` : null;
  // 제출한 회신이 닫혔으면(비교표 공개·선정·마무리, 기한 뒤 잠김) 그 회신의 견적서는 읽기 전용 (시안 c-doc ro)
  const inv = got.head.inviteId ? await getInviteById(got.head.inviteId) : null;
  const reply = inv && inv.cro_org_id === org.id ? await loadByInvite(inv).catch(() => null) : null;
  const submittedLock = !!reply && reply.draft?.status === "submitted" && (reply.closed || reply.locked);
  return <DocEditor head={got.head} initial={lock ? { ...got.data, layout: null } : got.data} style={lock ? { ...style, layout: "basic" } : style} canLayout={!lock} catalog={catalog} rates={Object.fromEntries(rates)} replyHref={replyHref} readOnly={!!s.demo} submittedLock={submittedLock} />;
}
