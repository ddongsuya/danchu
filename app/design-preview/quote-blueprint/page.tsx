import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { AppState } from "@/components/app/AppState";
import { Shell, type NavItem } from "@/components/shell/Shell";
import { BlueprintEditor } from "@/components/cro/quote/BlueprintEditor";
import { QuoteTabs } from "@/components/cro/quote/QuoteTabs";
import type { Session } from "@/lib/auth";
import { EXAMPLE_RULES } from "@/lib/blueprint-examples";
import { SAMPLE_HISTORY, SAMPLE_SENT } from "@/lib/blueprint-import-sample";
import { recountLocal } from "@/lib/quote-records";
import { sample } from "../quote-fixtures";
import "@/components/cro/quote/quote.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "견적 설계도 화면 검토 · 단추", robots: { index: false, follow: false } };

const NAV: NavItem[] = [
  { href: "/cro/requests", label: "받은 요청", icon: "inbox" },
  { href: "/cro/quotes", label: "제출한 견적", icon: "doc" },
  { href: "/design-preview/quote-fill", label: "견적서", icon: "quote" },
  { href: "/design-preview/catalog", label: "시험 표준", icon: "list" },
];

/**
 * 견적 설계도 규칙 화면 검토용 (로그인 없이, 저장 안 됨, 이 화면 안에서만 바뀐다). Vercel 미리보기 배포에서만 열린다.
 * 기본은 예시 규칙 6개(켜짐)와 예시 견적 이력 8건, 단추에서 보낸 예시 견적 4건(회복군 규칙을 끌지 묻는 카드가 보인다), ?empty=1 이면 규칙도 이력도 없는 처음 화면,
 * ?drafts=1 이면 규칙 없이 예시 이력 8건을 센 초안만 확인을 기다리는 화면.
 * "과거 견적서로 만들기"는 여기서만 열려 있고, 파일을 골라도 보내지 않고 예시 견적서 8건이 이력에 들어간다
 */
export default async function QuoteBlueprintPreview({ searchParams }: { searchParams: Promise<{ empty?: string; drafts?: string }> }) {
  const enabled = process.env.VERCEL_ENV === "preview" || (process.env.VERCEL_ENV !== "production" && process.env.DANCHU_DESIGN_PREVIEW === "1");
  if (!enabled) notFound();
  const sp = await searchParams;
  const { rows } = sample();
  const session: Session = {
    userId: "quote-preview", email: "preview@example.invalid", org: null, pendingOrg: null,
    profile: { id: "quote-preview", email: "preview@example.invalid", role: "cro", name: "검토 계정", company: null, dept: null, phone: null, org_type: null, cro_org_id: null },
  };
  return (
    <AppState>
      <Shell session={session} nav={NAV}>
        <div className="ph">
          <div>
            <Link href="/design-preview/quote-fill" className="crumb">견적서</Link>
            <h1>견적서 설정</h1>
            <p>우리 기관이 견적서를 쓸 때 챙기는 것을 규칙으로 적어 두면, 견적서 시험 카드에 칩으로 보여요. 의뢰자에게는 보이지 않아요.</p>
          </div>
        </div>
        <QuoteTabs at="blueprint" />
        <BlueprintEditor
          initial={sp.empty === "1" ? [] : sp.drafts === "1" ? recountLocal(SAMPLE_HISTORY, []).rules : EXAMPLE_RULES}
          localRecords={sp.empty === "1" ? [] : sp.drafts === "1" ? SAMPLE_HISTORY : [...SAMPLE_HISTORY, ...SAMPLE_SENT]}
          rows={rows.map((r) => ({ item_key: r.item_key, category: r.category, item: r.item, available: r.available, species: r.species, routes: r.routes }))}
          local
          importReady
          memory
        />
      </Shell>
    </AppState>
  );
}
