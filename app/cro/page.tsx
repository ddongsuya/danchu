import { redirect } from "next/navigation";
import * as Sentry from "@sentry/nextjs";
import { ErrorState } from "@/components/ui/ErrorState";
import { requireSession } from "@/lib/auth";
import { PendingOrg } from "@/components/cro/PendingOrg";
import { TodayView } from "@/components/cro/crm/TodayView";
import { loadCtx } from "@/components/cro/crm/load";
import { canUse } from "@/lib/plans";
import { todaySeoul } from "@/lib/format";
import { dbReady, listAwardsForOrg, listInvitesForOrg } from "@/lib/data";
import { buildPipeline } from "@/lib/pipeline";

export const dynamic = "force-dynamic";

/**
 * 오늘 (2026-11-07 CRM 1단계, 시안 v5 1번). 오늘 할 일(일정·할 일·단추 기한)과 손이 필요한 안건.
 * 옛 "견적 진행"은 /cro/requests (받은 요청). 예전 링크 /cro?sel= 는 그쪽으로 보낸다.
 */
export default async function CroToday({ searchParams }: { searchParams: Promise<{ sel?: string }> }) {
  const { sel } = await searchParams;
  if (sel && /^[0-9a-f-]{36}$/.test(sel)) redirect(`/cro/requests?sel=${sel}`);
  const s = await requireSession("cro");
  // 고객 관리가 없는 요금제(정식 서비스 뒤 무료·Plus)는 받은 요청이 첫 화면
  if (s.org?.status === "approved" && !canUse(s.org, "crm", todaySeoul())) redirect("/cro/requests");
  const orgId = s.org?.status === "approved" ? s.org.id : null;
  let got: Awaited<ReturnType<typeof loadCtx>>;
  let lists: [Awaited<ReturnType<typeof listInvitesForOrg>>, Awaited<ReturnType<typeof listAwardsForOrg>>];
  try {
    got = await loadCtx(s);
    // 받은 요청의 다음 할 일 (시안 v7 c-today 할 일 표). 받은 요청 화면과 같은 계산
    lists = got && orgId && dbReady() ? await Promise.all([listInvitesForOrg(orgId), listAwardsForOrg(orgId)]) : [[], []];
  } catch (e) {
    // 본문 자리에만 오류, 제목은 그대로 (시안 c-today~err). 일정만 따로 실패하는 경우는 없다: 할 일·일정이 한 번에 읽힌다
    Sentry.captureException(e, { tags: { where: "cro-today" } });
    return <><div className="ph"><div><h1>오늘</h1></div></div><ErrorState title="할 일을 불러오지 못했어요" /></>;
  }
  if (!got) return <><div className="ph"><div><h1>오늘</h1></div></div><PendingOrg org={s.org} pendingOrg={s.pendingOrg} /></>;
  const [invites, awards] = lists;
  return <TodayView c={got.c} undecided={[...got.bundle.danchu.values()]} reqs={buildPipeline(invites, awards)} />;
}
