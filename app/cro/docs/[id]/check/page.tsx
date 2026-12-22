import { notFound, redirect } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { dbReady } from "@/lib/data";
import { loadCatalog } from "@/lib/catalog-db";
import { docLock, loadDoc, loadQuoteRates } from "@/lib/quote-doc-db";
import { PendingOrg } from "@/components/cro/PendingOrg";
import { QuoteCheck } from "@/components/cro/quote/QuoteCheck";
import "@/components/cro/quote/quote.css";
import "@/components/cro/quote/check.css";

export const dynamic = "force-dynamic";

/** 확인할 곳 (12-17 시안 2번). 받은 요청이나 직접 만들기로 초안을 만든 직후 여기로 온다 */
export default async function CheckPage({ params }: { params: Promise<{ id: string }> }) {
  const s = await requireSession("cro");
  const org = s.org;
  if (!org || org.status !== "approved") return <PendingOrg org={org} pendingOrg={s.pendingOrg} />;
  if (!dbReady()) notFound();
  const { id } = await params;
  const catalogP = loadCatalog(org.id);
  const [got, catalog, rates] = await Promise.all([loadDoc(org.id, id), catalogP, loadQuoteRates(org.id, catalogP)]);
  if (!got) notFound();
  // 보낸 판은 고칠 수 없다. 편집 화면에서 수정본을 만든다 (0056)
  if ((await docLock(org.id, id, { replyClosed: false })) === "sent") redirect(`/cro/docs/${id}`);
  return <QuoteCheck head={got.head} initial={got.data} catalog={catalog} rates={Object.fromEntries(rates)} readOnly={!!s.demo} />;
}
