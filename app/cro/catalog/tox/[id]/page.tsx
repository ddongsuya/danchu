import { notFound } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { dbReady } from "@/lib/data";
import { getSupabaseAdmin } from "@/lib/supabase";
import { loadCatalog } from "@/lib/catalog-db";
import { kindOfCategory } from "@/lib/kind-design";
import { loadRates } from "@/lib/quote-doc-db";
import { loadPriceBook } from "@/lib/price-book-db";
import { PendingOrg } from "@/components/cro/PendingOrg";
import { RECOVERY_KEY, TK_KEY } from "@/lib/companions";
import { ToxStandard } from "@/components/cro/catalog/ToxStandard";
import "@/components/cro/catalog/catalog.css";
import "@/components/cro/catalog/model.css";

export const dynamic = "force-dynamic";

/** 독성시험 표준 설계 (2026-11-26). 군 구성·평가항목·추가 비용 단가. 효력 모델 표준과 같은 판 */
export default async function ToxStandardPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string }> }) {
  const { id } = await params;
  const tab = (await searchParams).tab === "rates" ? "rates" : "design";
  const s = await requireSession("cro");
  const org = s.org;
  if (!org) return <PendingOrg org={null} pendingOrg={s.pendingOrg} />;
  if (!dbReady()) notFound();
  const sb = getSupabaseAdmin();
  const [rows, rates, book] = await Promise.all([
    loadCatalog(org.id),
    loadRates(org.id),
    sb ? loadPriceBook(sb, org.id).catch((e) => { console.error("tox page price-book", e); return null; }) : null,
  ]);
  const row = rows.find((r) => r.id === id);
  if (!row || kindOfCategory(row.category) !== "tox") notFound();
  return (
    <ToxStandard
      row={row}
      linked={rows.filter((r) => r.available && (r.item_key === RECOVERY_KEY || r.item_key === TK_KEY))}
      siblings={rows.filter((r) => r.item_key === row.item_key)}
      rates={rates.get(row.item_key)}
      book={book ? { applyTox: !!book.applyTox, items: book.items } : null}
      readOnly={!!s.demo || org.status !== "approved"}
      tab={tab}
    />
  );
}
