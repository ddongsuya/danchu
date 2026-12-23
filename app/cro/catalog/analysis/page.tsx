import { requireSession } from "@/lib/auth";
import { dbReady } from "@/lib/data";
import { loadCatalog } from "@/lib/catalog-db";
import { nowPrices } from "@/lib/analysis-now";
import { loadAnalyses } from "@/lib/std-sheets-db";
import { PendingOrg } from "@/components/cro/PendingOrg";
import { AnalysisView } from "@/components/cro/catalog/AnalysisView";
import { ErrorState } from "@/components/ui/ErrorState";
import "@/components/cro/prices/prices.css";
import "@/components/cro/catalog/std-sheets.css";

export const dynamic = "force-dynamic";

/** 시험 표준 · 개별 분석 (0061). 분석 15개마다 항목 단가, 계산 기준, 고정비, QC, 보고서 */
export default async function CroAnalysisPage() {
  const s = await requireSession("cro");
  const org = s.org;
  if (!org) return <PendingOrg org={null} pendingOrg={s.pendingOrg} />;
  const load = async () => {
    const [sheets, rows] = dbReady() ? await Promise.all([loadAnalyses(org.id), loadCatalog(org.id)]) : [{}, []];
    return { sheets, now: nowPrices(rows) };
  };
  const got = await load().catch((e) => { console.error("analysis page", e); return null; });
  if (!got) return <><div className="ph"><div><h1>개별 분석</h1></div></div><ErrorState title="개별 분석 단가를 불러오지 못했어요" /></>;
  return <AnalysisView initial={got.sheets} now={got.now} readOnly={!!s.demo || org.status !== "approved"} />;
}
