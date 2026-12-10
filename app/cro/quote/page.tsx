import Link from "next/link";
import { requireSession } from "@/lib/auth";
import { loadStudies } from "@/lib/quote-studies-db";
import { studyReady } from "@/lib/quote-studies";
import { PendingOrg } from "@/components/cro/PendingOrg";
import { StudyEditor } from "@/components/cro/quote/StudyEditor";
import { QuoteTabs } from "@/components/cro/quote/QuoteTabs";

export const dynamic = "force-dynamic";

export default async function CroQuotePage() {
  const s = await requireSession("cro");
  const org = s.org;
  if (!org) return <PendingOrg org={null} pendingOrg={s.pendingOrg} />;
  const studies = await loadStudies(org.id);
  const ready = studies.filter(studyReady).length;
  return (
    <>
      <div className="ph">
        <div>
          <h1>견적서</h1>
          <p>
            카탈로그에 등록한 조합마다 표준 가격과 평가항목을 정해 두면, 견적서를 쓸 때 이 값에서 시작합니다. 금액, 가격 구성, 평가항목은 모두 이 기관이 정하며 다른 기관이나 의뢰자에게 보이지 않습니다.
          </p>
        </div>
        <span className="pill pill--tint">표준 가격 {ready} / {studies.length}</span>
      </div>
      <QuoteTabs current="studies" />
      {studies.length === 0 ? (
        <div className="card card--pad stack">
          <p>아직 카탈로그에 등록한 조합이 없습니다. 표준 시험은 카탈로그의 조합에서 시작합니다.</p>
          <div><Link className="b1" href="/cro/catalog">카탈로그에서 조합 등록하기</Link></div>
        </div>
      ) : (
        <StudyEditor initial={studies} />
      )}
    </>
  );
}
