import { requireSession } from "@/lib/auth";
import { dbReady } from "@/lib/data";
import { getSupabaseAdmin } from "@/lib/supabase";
import { loadPriceBook, type PriceBook } from "@/lib/price-book-db";
import { PendingOrg } from "@/components/cro/PendingOrg";
import { PriceBookView } from "@/components/cro/prices/PriceBookView";
import { PriceTabs } from "@/components/cro/prices/PriceTabs";
import { RatesView } from "@/components/cro/prices/RatesView";
import { AnalysisView } from "@/components/cro/catalog/AnalysisView";
import { ErrorState } from "@/components/ui/ErrorState";
import { nowPrices } from "@/lib/analysis-now";
import { loadCatalog } from "@/lib/catalog-db";
import type { Kind } from "@/lib/kind-design";
import { kindOfRow, type Rate } from "@/lib/quote-doc";
import { loadRates } from "@/lib/quote-doc-db";
import { loadAnalyses } from "@/lib/std-sheets-db";
import { isKind } from "@/lib/study-kinds";
import "@/components/cro/catalog/catalog.css";
import "@/components/cro/prices/prices.css";
import "@/components/cro/catalog/std-sheets.css";

export const dynamic = "force-dynamic";

/**
 * 단가표. 견적서를 고칠 때 쓰는 가격표를 갈래마다 한 장씩 둔다 (?k=, 2026-12-23).
 * 독성·PK = 시험마다 추가·차감 단가, 효력 = 항목 단가표 (0047, 켜면 독성 동물 단가에도 쓴다 0051), 개별 분석 = 분석 항목 단가 (0061)
 */
export default async function CroPricesPage({ searchParams }: { searchParams: Promise<{ k?: string }> }) {
  const s = await requireSession("cro");
  const org = s.org;
  if (!org) return <PendingOrg org={null} pendingOrg={s.pendingOrg} />;
  const k = (await searchParams).k, kind: Kind = isKind(k) ? k : "tox";
  const readOnly = !!s.demo || org.status !== "approved", sb = dbReady() ? getSupabaseAdmin() : null;
  const head = <><div className="ph"><div><h1>단가표</h1></div></div><PriceTabs on={kind} /></>;
  if (kind === "pd") {
    let book: PriceBook = { items: [], marginPct: 0, log: [] };
    let loadError = false;
    if (sb) {
      try {
        book = await loadPriceBook(sb, org.id);
      } catch (e) {
        console.error("price-book page", e);
        loadError = true;
      }
    }
    return <>{head}<PriceBookView initial={book} readOnly={readOnly} loadError={loadError} /></>;
  }
  const load = async () => {
    if (!sb) return { rows: [], rates: {}, sheets: {} };
    const [rows, rates, sheets] = await Promise.all([loadCatalog(org.id), kind === "other" ? new Map<string, Rate[]>() : loadRates(org.id), kind === "other" ? loadAnalyses(org.id) : {}]);
    return { rows, rates: Object.fromEntries(rates), sheets };
  };
  const got = await load().catch((e) => { console.error("rates page", e); return null; });
  if (!got) return <>{head}<ErrorState title="단가를 불러오지 못했어요" /></>;
  if (kind === "other") return <>{head}<AnalysisView initial={got.sheets} now={nowPrices(got.rows)} inPrices readOnly={readOnly} /></>;
  return <>{head}<RatesView key={kind} kind={kind} rows={got.rows.filter((r) => kindOfRow(r) === kind)} initial={got.rates} readOnly={readOnly} /></>;
}
