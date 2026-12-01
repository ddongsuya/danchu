"use client";

import { useEffect } from "react";
import * as Sentry from "@sentry/nextjs";
import { ErrorState } from "@/components/ui/ErrorState";

/** 캘린더 화면(시안 c-cal)을 그리다 난 오류: 본문 자리에만 오류와 다시 불러오기 */
export default function LoadError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  useEffect(() => {
    Sentry.captureException(error, { tags: { where: "cro-calendar" } });
  }, [error]);
  return <ErrorState title="일정을 불러오지 못했어요" code={error.digest} onRetry={retry} />;
}
