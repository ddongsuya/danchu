import { requireSession } from "@/lib/auth";
import { loadPriceTable, loadRule } from "@/lib/quote-pricing-db";
import { loadStudies } from "@/lib/quote-studies-db";
import { PendingOrg } from "@/components/cro/PendingOrg";
import { PricingEditor } from "@/components/cro/quote/PricingEditor";
import { QuoteTabs } from "@/components/cro/quote/QuoteTabs";

export const dynamic = "force-dynamic";

/** 표준 시험들의 가격 구성 항목을 키로 모은다 (항목 차감 방식에서 고를 목록) */
function partOptions(studies: { price_parts: { key: string; label: string }[] }[]) {
  const m = new Map<string, string>();
  for (const s of studies) for (const p of s.price_parts) if (p.key && !m.has(p.key)) m.set(p.key, p.label);
  return [...m].map(([key, label]) => ({ key, label }));
}

export default async function CroQuotePricingPage() {
  const s = await requireSession("cro");
  const org = s.org;
  if (!org) return <PendingOrg org={null} pendingOrg={s.pendingOrg} />;
  const [table, rule, studies] = await Promise.all([loadPriceTable(org.id), loadRule(org.id), loadStudies(org.id)]);
  return (
    <>
      <div className="ph">
        <div>
          <h1>견적서</h1>
          <p>설계를 바꿀 때 쓰는 단가와, 비GLP 전환·할인·절사 같은 계산 규칙을 정합니다. 모두 이 기관이 정하며 다른 기관이나 의뢰자에게 보이지 않습니다.</p>
        </div>
      </div>
      <QuoteTabs current="pricing" />
      <PricingEditor initialTable={table} initialRule={rule} partOptions={partOptions(studies)} />
    </>
  );
}
