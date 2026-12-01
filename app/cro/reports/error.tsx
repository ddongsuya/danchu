"use client";

import { useEffect } from "react";
import * as Sentry from "@sentry/nextjs";
import { ErrorState } from "@/components/ui/ErrorState";

/** 분석 화면(시안 c-reports)을 그리다 난 오류: 본문 자리에만 오류와 다시 불러오기 */
export default function LoadError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  useEffect(() => {
    Sentry.captureException(error, { tags: { where: "cro-reports" } });
  }, [error]);
  return <ErrorState title="분석을 불러오지 못했어요" code={error.digest} onRetry={retry} />;
}
