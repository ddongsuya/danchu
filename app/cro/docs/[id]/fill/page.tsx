import { notFound, redirect } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { dbReady } from "@/lib/data";
import { loadCatalog } from "@/lib/catalog-db";
import { docContext } from "@/lib/quote-doc-context";
import { loadDoc, loadRates, loadStyle } from "@/lib/quote-doc-db";
import { loadPriceBook } from "@/lib/price-book-db";
import { toxBookRates } from "@/lib/tox-price";
import { getSupabaseAdmin } from "@/lib/supabase";
import { featureError } from "@/lib/plan-usage";
import { PendingOrg } from "@/components/cro/PendingOrg";
import { QuoteFill } from "@/components/cro/quote/QuoteFill";
import "@/components/cro/quote/quote.css";

export const dynamic = "force-dynamic";

/** 견적서 질문 화면. ?step= 로 시작 질문을 정한다 (새 견적서를 만든 직후 "price" 또는 "change") */
export default async function FillPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ step?: string; test?: string }> }) {
  const s = await requireSession("cro");
  const org = s.org;
  if (!org || org.status !== "approved") return <PendingOrg org={org} pendingOrg={s.pendingOrg} />;
  if (!dbReady()) notFound();
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const sb = getSupabaseAdmin();
  const catalogP = loadCatalog(org.id);
  const [got, catalog, rates0, style, book] = await Promise.all([loadDoc(org.id, id), catalogP, loadRates(org.id), loadStyle(org.id, org.name), sb ? loadPriceBook(sb, org.id).catch(() => null) : null]);
  const rates = toxBookRates(rates0, catalog, book);
  if (!got) notFound();
  // 보냈거나 제출이 끝난 견적서는 고칠 수 없다. 편집 화면에서 수정 견적을 만든다 (0056)
  const { lock: locked, replyHref } = await docContext(org.id, got.head);
  if (locked) redirect(`/cro/docs/${id}`);
  const lock = !!featureError(org, "branding");
  return <QuoteFill head={got.head} initial={lock ? { ...got.data, layout: null } : got.data} style={lock ? { ...style, layout: "basic" } : style} catalog={catalog.filter((c) => c.available)} rates={Object.fromEntries(rates)} replyHref={replyHref} start={sp.step} startTest={sp.test} readOnly={!!s.demo} book={book ? { items: book.items, marginPct: book.marginPct } : null} />;
}
