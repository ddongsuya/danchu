import { requireSession } from "@/lib/auth";
import { dbReady } from "@/lib/data";
import { loadCatalog } from "@/lib/catalog-db";
import { loadAnalyses, loadBundles } from "@/lib/std-sheets-db";
import { PendingOrg } from "@/components/cro/PendingOrg";
import { BundleView } from "@/components/cro/catalog/BundleView";
import { ErrorState } from "@/components/ui/ErrorState";
import "@/components/cro/prices/prices.css";
import "@/components/cro/catalog/std-sheets.css";

export const dynamic = "force-dynamic";

/** 시험 표준 · 묶음 (0061). 제품 유형마다 필요한 시험 구성과 묶음 금액 */
export default async function CroBundlePage() {
  const s = await requireSession("cro");
  const org = s.org;
  if (!org) return <PendingOrg org={null} pendingOrg={s.pendingOrg} />;
  const load = () => Promise.all([loadBundles(org.id), loadAnalyses(org.id), loadCatalog(org.id)]);
  const got = dbReady() ? await load().catch((e) => { console.error("bundle page", e); return null; }) : ([{}, {}, []] as Awaited<ReturnType<typeof load>>);
  if (!got) return <><div className="ph"><div><h1>묶음</h1></div></div><ErrorState title="묶음을 불러오지 못했어요" /></>;
  const [sets, sheets, rows] = got;
  return <BundleView initial={sets} catalog={rows} sheets={sheets} readOnly={!!s.demo || org.status !== "approved"} />;
}
