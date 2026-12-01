import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { OrgForm } from "@/components/cro/OrgForm";
import { OrgMembers } from "@/components/cro/OrgMembers";
import type { CroOrg } from "@/lib/auth";
import { Frame } from "../cro-crm/frame";
import { previewEnabled } from "../cro-crm/fixtures";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "기관 설정 검토 · 단추", robots: { index: false, follow: false } };

const ORG: CroOrg = {
  id: "preview-org", name: "예시 기관 가", status: "approved", business_no: null, website: null, address: null,
  contact_name: "대표 계정", contact_email: "owner@example.invalid", contact_phone: null, glp_certs: [], aaalac: null, other_certs: null,
  categories: ["일반독성", "유전독성"], intro: null, created_at: "2026-06-01T00:00:00Z", approved_at: "2026-06-01T00:00:00Z",
};
const day = (n: number) => new Date(Date.now() - n * 864e5).toISOString();
const MEMBERS = [
  { id: "m1", name: "대표 계정", email: "owner@example.invalid", phone: null, created_at: day(120), org_role: "owner", last_seen_at: day(0) },
  { id: "m2", name: "견적 담당", email: "quote@example.invalid", phone: null, created_at: day(90), org_role: "member", last_seen_at: day(0) },
  { id: "m3", name: "영업 담당", email: "sales@example.invalid", phone: null, created_at: day(60), org_role: "member", last_seen_at: day(1) },
];
const PENDING = [{ id: "p1", name: null, email: "study@example.invalid", phone: null, created_at: day(5) }];

/** 기관 설정 검토 (시안 c-set-org · c-set-members · c-set-members-req). ?req=0 이면 연결 요청 없음 */
export default async function CroOrgPreview({ searchParams }: { searchParams: Promise<{ req?: string }> }) {
  if (!previewEnabled()) notFound();
  const { req } = await searchParams;
  return (
    <Frame>
      <div className="stack" style={{ gap: 24, maxWidth: 880 }}>
        <h1>기본 정보</h1>
        <OrgForm org={ORG} />
        <h2>구성원</h2>
        <OrgMembers members={MEMBERS} pending={req === "0" ? [] : PENDING} isOwner selfId="m1" />
      </div>
    </Frame>
  );
}
