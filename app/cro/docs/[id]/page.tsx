import { notFound } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { dbReady } from "@/lib/data";
import { loadCatalog } from "@/lib/catalog-db";
import { docLock, listRevs, loadDoc, loadQuoteRates, loadRev, loadStyle } from "@/lib/quote-doc-db";
import { featureError } from "@/lib/plan-usage";
import { PendingOrg } from "@/components/cro/PendingOrg";
import { DocEditor } from "@/components/cro/quote/DocEditor";
import { listRules } from "@/lib/blueprint-db";
import { memoryRecords } from "@/lib/quote-records-db";
import { getInviteById } from "@/lib/data";
import { loadByInvite } from "@/lib/quote-load";
import "@/components/cro/quote/quote.css";

export const dynamic = "force-dynamic";

/** 견적서 편집. ?rev=N 이면 지난 판을 읽기 전용으로 (0056) */
export default async function DocPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ rev?: string }> }) {
  const s = await requireSession("cro");
  const org = s.org;
  if (!org || org.status !== "approved") return <PendingOrg org={org} pendingOrg={s.pendingOrg} />;
  if (!dbReady()) notFound();
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const catalogP = loadCatalog(org.id);
  // 기관 설계도(0057)를 못 읽어도 견적서는 연다. 칩만 빠진다
  const [got, catalog, rates, style, blueprint] = await Promise.all([loadDoc(org.id, id), catalogP, loadQuoteRates(org.id, catalogP), loadStyle(org.id, org.name), listRules(org.id, { onlyOn: true }).catch(() => [])]);
  if (!got) notFound();
  // 비슷한 지난 견적 (6번): 우리 기관 기록만. AI 기억 쓰기를 꺼 두었거나 표가 없으면 칸을 숨긴다. 이 견적서 자신은 뺀다
  const memory = await memoryRecords(org.id, got.head.docNo).catch(() => null);
  // 판 고르기는 Pro(branding). 잠겨 있으면 단추 기본 판으로
  const lock = !!featureError(org, "branding");
  const replyHref = got.head.inviteId ? `/cro/r/${got.head.inviteId}/reply?doc=${got.head.id}` : null;
  // 제출한 회신이 닫혔으면(비교표 공개·선정·마무리, 기한 뒤 잠김) 그 회신의 견적서는 읽기 전용 (시안 c-doc ro)
  const inv = got.head.inviteId ? await getInviteById(got.head.inviteId) : null;
  const reply = inv && inv.cro_org_id === org.id ? await loadByInvite(inv).catch(() => null) : null;
  const replyClosed = !!reply && reply.draft?.status === "submitted" && (reply.closed || reply.locked);
  // 보낸 판·닫힌 회신에 제출한 판은 잠긴다. 수정본을 만들면 다음 판을 고친다 (0056)
  const [docLocked, revs] = await Promise.all([docLock(org.id, id, { replyClosed }), listRevs(org.id, id)]);
  const want = sp.rev !== undefined && /^\d{1,2}$/.test(sp.rev) ? Number(sp.rev) : null;
  const old = want !== null && want < (got.head.rev ?? 0) ? await loadRev(org.id, got.head, want) : null;
  const shown = old ?? got;
  const shownRev = shown.head.rev ?? 0;
  // 이전 판과 비교: 보는 판 바로 앞 판
  const prevRow = revs.find((r) => r.rev < shownRev) ?? null;
  const prev = prevRow ? await loadRev(org.id, got.head, prevRow.rev) : null;
  const strip = (d: typeof shown.data) => (lock ? { ...d, layout: null } : d);
  return (
    <DocEditor
      key={shownRev}
      head={shown.head} initial={strip(shown.data)} style={lock ? { ...style, layout: "basic" } : style} canLayout={!lock}
      catalog={catalog} rates={Object.fromEntries(rates)} replyHref={replyHref} readOnly={!!s.demo}
      lock={old ? null : docLocked} oldRev={old ? { current: got.head.rev ?? 0 } : null}
      revs={revs} prev={prev ? { rev: prev.head.rev ?? 0, data: prev.data } : null}
      blueprint={blueprint}
      memory={memory}
    />
  );
}
