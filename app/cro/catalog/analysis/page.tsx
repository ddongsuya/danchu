import { requireSession } from "@/lib/auth";
import { dbReady } from "@/lib/data";
import { loadCatalog } from "@/lib/catalog-db";
import { analysisOf } from "@/lib/analysis";
import { loadAnalyses } from "@/lib/std-sheets-db";
import { PendingOrg } from "@/components/cro/PendingOrg";
import { AnalysisView, type NowPrice } from "@/components/cro/catalog/AnalysisView";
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
    // 지금 시험 표준에 적힌 금액 (분석 항목 단가를 정하기 전의 1식·검체당 금액)
    const now: NowPrice[] = rows.flatMap((r) => { const a = analysisOf(r.item_key), p = r.std_price ?? r.price_min; return a && p != null ? [{ key: a.key, line: a.focus?.[0] ?? null, item: r.item, price: p, perSample: r.unit === "per_sample" }] : []; });
    return { sheets, now };
  };
  const got = await load().catch((e) => { console.error("analysis page", e); return null; });
  if (!got) return <><div className="ph"><div><h1>개별 분석</h1></div></div><ErrorState title="개별 분석 단가를 불러오지 못했어요" /></>;
  return <AnalysisView initial={got.sheets} now={got.now} readOnly={!!s.demo || org.status !== "approved"} />;
}
