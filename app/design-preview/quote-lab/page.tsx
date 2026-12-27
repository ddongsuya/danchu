import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AppState } from "@/components/app/AppState";
import { Shell, type NavItem } from "@/components/shell/Shell";
import type { Session } from "@/lib/auth";
import { LabClient } from "@/components/cro/quote-lab/LabClient";
import "@/components/cro/quote-lab/lab.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "견적서 테스트 모드 · 단추", robots: { index: false, follow: false } };

const B = "/design-preview/quote-lab";
// 화면 사이를 오가는 길은 본문의 단계 탭이 맡는다. 메뉴 항목은 같은 주소라 하나만 둔다.
const NAV: NavItem[] = [{ href: B, label: "견적서 테스트", icon: "quote", group: "견적" }];

const SESSION: Session = {
  userId: "quote-lab", email: "preview@example.invalid", org: null, pendingOrg: null,
  profile: { id: "quote-lab", email: "preview@example.invalid", role: "cro", name: "검토 계정", company: null, dept: null, phone: null, org_type: null, cro_org_id: null },
};

/**
 * 견적서 테스트 모드 (재설계 2026-12-18). 상황을 고르면 그 상황의 예시 데이터로 견적서 화면이 열린다.
 * 로그인 없이 Vercel 미리보기 배포에서만 열리고, 운영 DB를 읽거나 쓰지 않는다. 넣은 값은 그 기기에만 남는다.
 * ?s=상황 번호, ?v=inbox|check|send
 */
export default async function QuoteLabPage({ searchParams }: { searchParams: Promise<{ s?: string; v?: string }> }) {
  const enabled = process.env.VERCEL_ENV === "preview" || (process.env.VERCEL_ENV !== "production" && process.env.DANCHU_DESIGN_PREVIEW === "1");
  if (!enabled) notFound();
  const sp = await searchParams;
  const view = sp.v === "check" || sp.v === "send" || sp.v === "inbox" ? sp.v : null;
  return (
    <AppState>
      <Shell session={SESSION} nav={NAV}>
        <LabClient sid={sp.s ?? null} view={view} />
      </Shell>
    </AppState>
  );
}
