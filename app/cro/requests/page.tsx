import { requireSession } from "@/lib/auth";
import { dbReady, listAwardsForOrg, listInvitesForOrg } from "@/lib/data";
import { PendingOrg } from "@/components/cro/PendingOrg";
import Link from "next/link";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { CRO_PATHS } from "@/components/cro/Pipeline";
import { RequestsBoard, awardLiteOf, type BoardQuery, type Tab } from "@/components/cro/RequestsBoard";
import { canUse, inPilotPeriod, monthlyQuoteLimit } from "@/lib/plans";
import { draftStates } from "@/lib/quote-doc-db";
import { quotesThisMonth } from "@/lib/plan-usage";
import { todaySeoul } from "@/lib/format";
import { buildPipeline } from "@/lib/pipeline";
import { getSupabaseAdmin } from "@/lib/supabase";

export const dynamic = "force-dynamic";

/**
 * 받은 요청 (2026-11-07, 옛 "견적 진행", CRM 1단계에서 /cro → /cro/requests). 받은 요청 · 제출한 견적 · 수주를 요청 하나의 흐름으로 본다.
 * ?sel=<초대 id> 는 오른쪽(휴대폰은 다음 화면) 상세. 빠진 배포는 승인·분야 변경 시점과 매일 크론이 채운다.
 */
type Sp = { sel?: string; tab?: string; q?: string; cat?: string; due?: string; glp?: string; sp?: string; sort?: string };
const one = (v: unknown, max = 60) => (typeof v === "string" ? v.slice(0, max) : "");

export default async function CroRequests({ searchParams }: { searchParams: Promise<Sp> }) {
  const s = await requireSession("cro");
  const org = s.org;
  if (!org || org.status !== "approved") {
    return (
      <>
        <div className="ph"><div><h1>받은 요청</h1></div></div>
        <PendingOrg org={org} pendingOrg={s.pendingOrg} />
      </>
    );
  }
  const sp = await searchParams;
  const tab = (["new", "draft", "sent", "won"] as const).find((t) => t === sp.tab) ?? "all";
  const query: BoardQuery = {
    tab: tab as Tab,
    q: one(sp.q),
    cat: one(sp.cat),
    due: ["7", "14", "30"].includes(one(sp.due)) ? one(sp.due) : "",
    glp: ["GLP", "Non-GLP"].includes(one(sp.glp)) ? one(sp.glp) : "",
    sp: one(sp.sp),
    sel: sp.sel && /^[0-9a-f-]{36}$/.test(sp.sel) ? sp.sel : null,
    sort: sp.sort === "due" ? "due" : "",
  };
  let loaded: [Awaited<ReturnType<typeof listInvitesForOrg>>, Awaited<ReturnType<typeof listAwardsForOrg>>];
  try {
    loaded = dbReady() ? await Promise.all([listInvitesForOrg(org.id), listAwardsForOrg(org.id)]) : [[], []];
  } catch {
    // 목록 자리에만 오류. 제목은 그대로 둔다 (시안 c-req~err)
    return (
      <>
        <div className="ph"><div><h1>받은 요청</h1></div></div>
        <ErrorState title={tab === "sent" ? "제출한 견적을 불러오지 못했어요" : tab === "won" ? "선정된 요청을 불러오지 못했어요" : "받은 요청을 불러오지 못했어요"} />
      </>
    );
  }
  const [invites, awards] = loaded;
  const items = buildPipeline(invites, awards);
  // 선정된 의뢰자 → 고객사 화면 (0038). 아직 고객사로 들어오지 않았으면 고객사 목록으로 (목록을 열면 들어온다)
  // 요금제에 없는 화면(고객사: Pro, 시험 목록: Plus)으로는 링크하지 않는다 (0044)
  const today = todaySeoul();
  const crm = canUse(org, "crm", today);
  const sb = dbReady() && crm ? getSupabaseAdmin() : null;
  const { data: links } = sb ? await sb.from("cro_crm_contacts").select("danchu_key, company_id").eq("org_id", org.id).not("danchu_key", "is", null) : { data: null };
  const companyOf = Object.fromEntries((links ?? []).map((l) => [l.danchu_key as string, l.company_id]));
  const paths = { ...CRO_PATHS, clients: crm ? CRO_PATHS.clients : null, catalog: canUse(org, "tests", today) ? CRO_PATHS.catalog : null };
  const direct = canUse(org, "quote_tool", today) ? "/cro/docs/new" : undefined;
  // 오른쪽 상세의 첨부 개수 (시안 c-req "첨부 2건 · 참여 뒤 열람"). 참여 전에는 개수만 보이고 파일은 참여한 뒤에 열린다
  const rfqOf = new Map(invites.map((i) => [i.id, i.rfq_id]));
  const { data: fileRows } = dbReady() && invites.length ? await getSupabaseAdmin()!.from("rfq_files").select("rfq_id").in("rfq_id", [...new Set(rfqOf.values())]).eq("scope", "request").not("uploaded_at", "is", null) : { data: null };
  const perRfq = new Map<string, number>();
  for (const f of fileRows ?? []) perRfq.set(f.rfq_id, (perRfq.get(f.rfq_id) ?? 0) + 1);
  const attach = fileRows ? Object.fromEntries([...rfqOf].map(([inv, rfq]) => [inv, perRfq.get(rfq) ?? 0])) : undefined;
  // 참여해 작성 중인 요청의 견적서 초안: 확인할 곳 수와 지금까지 정해진 금액 (12-17 시안 1번). 못 읽어도 목록은 연다
  const drafts = dbReady() && canUse(org, "quote_tool", today) ? await draftStates(org.id, org.name, items.filter((x) => x.tab === "draft").map((x) => x.id)).catch(() => ({})) : {};
  // 무료 요금제(2028년 이후) 이번 달 견적 한도. 위 바 사용량과 같은 값 (app/cro/layout.tsx)
  const limit = !inPilotPeriod(today) ? monthlyQuoteLimit(org, today) : null;
  const quota = limit != null ? { used: dbReady() ? await quotesThisMonth(org.id) : 0, limit } : undefined;
  if (!items.length && !awards.length) {
    return (
      <>
        <div className="ph"><div><h1>받은 요청</h1></div></div>
        <EmptyState kind="first" title="아직 받은 요청이 없어요" action={<Link href="/cro/org" className="b1 bsm">기관 정보 채우기</Link>}>
          수행 분야를 채우면 분야가 맞는 요청의 참여 안내를 받아요.
        </EmptyState>
      </>
    );
  }
  // 선정 탭: 선정된 요청 (선정 뒤라 의뢰자 연락처가 열려 있다, identityVisible)
  const awardLite = awards.map(awardLiteOf);
  return <RequestsBoard items={items} awards={awardLite} query={query} paths={paths} companyOf={companyOf} today={today} attach={attach} drafts={drafts} direct={direct} quota={quota} />;
}
