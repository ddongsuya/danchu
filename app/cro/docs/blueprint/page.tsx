import Link from "next/link";
import { notFound } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { dbReady } from "@/lib/data";
import { loadCatalog } from "@/lib/catalog-db";
import { listRules } from "@/lib/blueprint-db";
import { recordSummary } from "@/lib/quote-records-db";
import { featureError } from "@/lib/plan-usage";
import { PendingOrg } from "@/components/cro/PendingOrg";
import { BlueprintEditor } from "@/components/cro/quote/BlueprintEditor";
import { QuoteTabs } from "@/components/cro/quote/QuoteTabs";
import "@/components/cro/quote/quote.css";

export const dynamic = "force-dynamic";

/** 우리 기관 견적 설계도 (0057): "이 조건이면 이것을 더한다" 규칙. 기관 안에서만 쓴다 */
export default async function BlueprintPage() {
  const s = await requireSession("cro");
  const org = s.org;
  if (!org || org.status !== "approved") return <PendingOrg org={org} pendingOrg={s.pendingOrg} />;
  if (!dbReady()) notFound();
  const locked = featureError(org, "quote_tool");
  // 견적 이력 표(0058)가 아직 없으면 null 로 두고 이력 칸을 숨긴다
  const [rules, catalog, history] = await Promise.all([listRules(org.id).catch(() => []), loadCatalog(org.id), recordSummary(org.id).catch(() => null)]);
  return (
    <>
      <div className="ph">
        <div>
          <Link href="/cro/docs" className="crumb">견적서</Link>
          <h1>견적서 설정</h1>
          <p>우리 기관이 견적서를 쓸 때 챙기는 것을 규칙으로 적어 두면, 견적서 시험 카드에 칩으로 보여요. 의뢰자에게는 보이지 않아요.</p>
        </div>
      </div>
      <QuoteTabs at="blueprint" />
      {locked && <p className="fld__help">{locked}</p>}
      <BlueprintEditor
        initial={rules}
        rows={catalog.map((r) => ({ item_key: r.item_key, category: r.category, item: r.item, available: r.available, species: r.species, routes: r.routes }))}
        readOnly={!!s.demo || !!locked}
        history={history}
      />
    </>
  );
}
