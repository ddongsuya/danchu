import { Suspense } from "react";
import { requireSession } from "@/lib/auth";
import { dbReady } from "@/lib/data";
import { loadCatalog } from "@/lib/catalog-db";
import { catalogItems } from "@/lib/catalog";
import { loadRates } from "@/lib/quote-doc-db";
import { PendingOrg } from "@/components/cro/PendingOrg";
import { TestList } from "@/components/cro/catalog/TestList";
import { ErrorState } from "@/components/ui/ErrorState";
import "@/components/cro/catalog/catalog.css";

export const dynamic = "force-dynamic";

/** 시험 목록 (기관 카탈로그). 조건·표준가·추가 비용 단가를 한 화면에서 고친다 */
export default async function CroCatalogPage() {
  const s = await requireSession("cro");
  const org = s.org;
  if (!org) return <PendingOrg org={null} pendingOrg={s.pendingOrg} />;
  let loaded: [Awaited<ReturnType<typeof loadCatalog>>, Awaited<ReturnType<typeof loadRates>>];
  try {
    loaded = dbReady() ? await Promise.all([loadCatalog(org.id), loadRates(org.id)]) : [[], new Map()];
  } catch {
    // 목록 자리에만 오류와 다시 불러오기 (시안 c-catalog err)
    return <><div className="ph"><div><h1>시험 목록</h1></div></div><ErrorState title="시험 목록을 불러오지 못했어요" /></>;
  }
  const [rows, rates] = loaded;
  return (
    <Suspense>
      <TestList items={catalogItems()} initialRows={rows} initialRates={Object.fromEntries(rates)} orgCategories={org.categories} readOnly={!!s.demo} />
    </Suspense>
  );
}
