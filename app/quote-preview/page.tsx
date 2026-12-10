import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AppState } from "@/components/app/AppState";
import { Shell, type NavItem } from "@/components/shell/Shell";
import { StudyEditor } from "@/components/cro/quote/StudyEditor";
import { PricingEditor } from "@/components/cro/quote/PricingEditor";
import { QuoteTabs } from "@/components/cro/quote/QuoteTabs";
import { QUOTE_PART_OPTIONS, QUOTE_PRICE_TABLE, QUOTE_RULE, QUOTE_STUDIES } from "@/app/design-preview/quote-fixtures";
import type { Session } from "@/lib/auth";

export const dynamic = "force-dynamic";
const TABS = { studies: "/quote-preview", pricing: "/quote-preview?view=pricing" };
export const metadata: Metadata = { title: "견적서 툴 미리보기 · 단추", robots: { index: false, follow: false } };

/**
 * 견적서 툴 예시 화면. Vercel 미리보기 배포(또는 로컬 DANCHU_DESIGN_PREVIEW=1)에서만 열리고 운영 배포에서는 404.
 * 합성 데이터만 쓰며 저장 요청을 보내지 않는다. 인증 경로나 데이터 접근은 바꾸지 않는다 (/request-preview 와 같은 방식).
 */
export default async function QuotePreview({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const enabled = process.env.VERCEL_ENV === "preview" ||
    (process.env.VERCEL_ENV !== "production" && process.env.DANCHU_DESIGN_PREVIEW === "1");
  if (!enabled) notFound();
  const view = (await searchParams).view === "pricing" ? "pricing" : "studies";

  const session: Session = {
    userId: "quote-preview", email: "preview@example.invalid", org: null, pendingOrg: null,
    profile: { id: "quote-preview", email: "preview@example.invalid", role: "cro", name: "견적서 검토", company: "예시 기관", dept: null, phone: null, org_type: null, cro_org_id: null },
  };
  const nav: NavItem[] = [
    { href: "/cro", label: "받은 요청", icon: "inbox", exact: true },
    { href: "/cro/quotes", label: "제출한 견적", icon: "doc" },
    { href: "/cro/catalog", label: "카탈로그", icon: "list" },
    { href: "/quote-preview", label: "견적서", icon: "plus" },
    { href: "/cro/notifications", label: "알림", icon: "bell" },
    { href: "/cro/org", label: "기관", icon: "org" },
    { href: "/cro/awards", label: "수주", icon: "award" },
  ];

  return <AppState><Shell session={session} nav={nav}>
    <div className="note note--tint" style={{ marginBottom: 20, flexDirection: "column", gap: 4 }}>
      <b>견적서 툴 미리보기</b>
      <span>예시 기관과 예시 금액으로 만든 화면입니다. 입력은 해 볼 수 있지만 저장되지 않습니다.</span>
    </div>
    {view === "studies" ? <>
      <div className="ph">
        <div>
          <h1>견적서</h1>
          <p>카탈로그에 등록한 조합마다 표준 가격과 평가항목을 정해 두면, 견적서를 쓸 때 이 값에서 시작합니다. 금액, 가격 구성, 평가항목은 모두 이 기관이 정하며 다른 기관이나 의뢰자에게 보이지 않습니다.</p>
        </div>
        <span className="pill pill--tint">표준 가격 3 / 4</span>
      </div>
      <QuoteTabs current="studies" hrefs={TABS} />
      <StudyEditor initial={QUOTE_STUDIES} preview openId={QUOTE_STUDIES[0].id} />
    </> : <>
      <div className="ph">
        <div>
          <h1>견적서</h1>
          <p>설계를 바꿀 때 쓰는 단가와, 비GLP 전환·할인·절사 같은 계산 규칙을 정합니다. 모두 이 기관이 정하며 다른 기관이나 의뢰자에게 보이지 않습니다.</p>
        </div>
      </div>
      <QuoteTabs current="pricing" hrefs={TABS} />
      <PricingEditor initialTable={QUOTE_PRICE_TABLE} initialRule={QUOTE_RULE} partOptions={QUOTE_PART_OPTIONS} preview />
    </>}
  </Shell></AppState>;
}
