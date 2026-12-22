import { notFound, redirect } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { dbReady } from "@/lib/data";
import { loadCatalog } from "@/lib/catalog-db";
import { docContext } from "@/lib/quote-doc-context";
import { loadDoc, loadQuoteRates } from "@/lib/quote-doc-db";
import { PendingOrg } from "@/components/cro/PendingOrg";
import { loadAnalyses } from "@/lib/std-sheets-db";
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
  const [got, catalog, rates, sheets] = await Promise.all([loadDoc(org.id, id), catalogP, loadQuoteRates(org.id, catalogP), loadAnalyses(org.id)]);
  if (!got) notFound();
  // 보냈거나 제출이 끝난 견적서는 고칠 수 없다. 편집 화면에서 수정 견적을 만든다 (0056)
  const c = await docContext(org.id, got.head);
  if (c.lock) redirect(`/cro/docs/${id}`);
  return <QuoteCheck head={got.head} initial={got.data} catalog={catalog} sheets={sheets} rates={Object.fromEntries(rates)} prev={c.prev} asked={c.asked} readOnly={!!s.demo} />;
}
