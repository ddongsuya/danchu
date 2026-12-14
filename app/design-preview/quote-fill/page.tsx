import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AppState } from "@/components/app/AppState";
import { Shell, type NavItem } from "@/components/shell/Shell";
import { QuoteFill } from "@/components/cro/quote/QuoteFill";
import type { Session } from "@/lib/auth";
import "@/components/cro/quote/quote.css";
import { DocEditor } from "@/components/cro/quote/DocEditor";
import { quoteSample, withPreviewBlueprint, withPreviewRules } from "../quote-fixtures";
import type { BpRule } from "@/lib/blueprint";
import { docTotals, type DocData } from "@/lib/quote-doc";
import type { RevRow } from "@/lib/quote-revs";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "견적서 질문 화면 검토 · 단추", robots: { index: false, follow: false } };

const NAV: NavItem[] = [
  { href: "/cro/requests", label: "받은 요청", icon: "inbox" },
  { href: "/cro/quotes", label: "제출한 견적", icon: "doc" },
  { href: "/design-preview/quote-fill", label: "견적서", icon: "quote" },
  { href: "/design-preview/catalog", label: "시험 목록", icon: "list" },
];

/**
 * 견적서 질문 화면 검토용 (로그인 없이, 저장 안 됨). Vercel 미리보기 배포에서만 열린다.
 * ?step=kind|client|tests|price|change|detail|terms|review, ?new=1 이면 새 견적서, ?kind=pd|pk|other 면 그 갈래의 받은 요청 견적서,
 * ?view=edit 면 같은 견적서를 직접 편집 화면으로, ?rules=1 이면 계산 규칙을 켠 견적서 (자동 저장은 실패로 표시된다)
 * ?lock=sent 면 보낸 판(잠김), ?lock=1 이면 제출한 회신의 판, ?rev=1 이면 Rev.1 수정본과 이전 판 비교
 * ?bp=1 이면 예시 설계도 규칙을 켠 견적서 (시험 카드의 제안 칩과 비슷한 지난 견적 칸)
 */
export default async function QuoteFillPreview({ searchParams }: { searchParams: Promise<{ step?: string; new?: string; kind?: string; view?: string; lock?: string; rules?: string; rev?: string; bp?: string }> }) {
  const enabled = process.env.VERCEL_ENV === "preview" || (process.env.VERCEL_ENV !== "production" && process.env.DANCHU_DESIGN_PREVIEW === "1");
  if (!enabled) notFound();
  const sp = await searchParams;
  const s0 = quoteSample(sp.kind);
  const s1 = sp.rules === "1" ? withPreviewRules(s0) : s0;
  const bp = sp.bp === "1" ? withPreviewBlueprint(s1) : null;
  const { rows, rates, style, head, kind, data } = bp ?? s1;
  const blueprint: BpRule[] = bp?.blueprint ?? [];
  const memory = bp?.memory ?? null;
  // 수정본 검토: 처음 판은 첫 시험이 10% 비쌌고 할인이 없었다고 본다
  const revd = sp.rev === "1";
  const prevData: DocData | null = revd
    ? { ...data, discount: 0, tests: data.tests.map((t, i) => (i === 0 && t.std.price !== null ? { ...t, std: { ...t.std, price: Math.round((t.std.price * 1.1) / 10000) * 10000 } } : t)) }
    : null;
  const revs: RevRow[] = prevData ? [{ rev: 0, issuedOn: "2026-11-01", supply: docTotals(prevData).supply, sentAt: "2026-11-02T01:00:00Z", madeAt: "2026-11-07T01:00:00Z", revNote: "" }] : [];
  const lockKind = sp.lock === "sent" ? "sent" : sp.lock === "1" ? "submitted" : null;
  const session: Session = {
    userId: "quote-preview", email: "preview@example.invalid", org: null, pendingOrg: null,
    profile: { id: "quote-preview", email: "preview@example.invalid", role: "cro", name: "검토 계정", company: null, dept: null, phone: null, org_type: null, cro_org_id: null },
  };
  return (
    <AppState>
      <Shell session={session} nav={NAV}>
        {sp.view === "edit" ? <DocEditor head={{ ...head, id: "preview", rfqNo: kind ? "DC-2026-0201" : null, ...(revd ? { rev: 1, revNote: "첫 시험 단가를 조정하고 할인을 넣음" } : {}) }} initial={revd ? { ...data, discount: data.discount || 1000000 } : data} style={style} catalog={rows} rates={rates} replyHref={null} lock={lockKind} revs={revs} prev={prevData ? { rev: 0, data: prevData } : null} blueprint={blueprint} memory={memory} /> : <QuoteFill head={sp.new ? null : kind ? { ...head, rfqNo: "DC-2026-0201" } : head} initial={sp.new ? null : data} style={style} catalog={rows} rates={rates} replyHref={null} start={sp.step} />}
      </Shell>
    </AppState>
  );
}
