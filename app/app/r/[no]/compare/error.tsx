"use client";

import { useSearchParams } from "next/navigation";
import { ErrorState } from "@/components/ui/ErrorState";

/** 비교 보고서 부(?tab=)마다 오류 제목 (시안 r-compare err · r-compare-sum err · r-compare-tests err). 탭 이름은 components/app/CompareReport */
const TITLE: Record<string, string> = { r2: "금액·기간을 불러오지 못했어요", r4: "시험 설명을 불러오지 못했어요" };

/** 비교표를 그리다 난 오류: 본문 자리에만 오류와 다시 불러오기 */
export default function CompareError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  const tab = useSearchParams().get("tab") ?? "";
  return <ErrorState title={TITLE[tab] ?? "비교표를 불러오지 못했어요"} code={error.digest} onRetry={retry} />;
}
