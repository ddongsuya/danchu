"use client";

import dynamic from "next/dynamic";

/** 넣은 값과 표시는 그 기기에만 있으므로 화면은 브라우저에서만 그린다 (서버 화면과 어긋나지 않게) */
export const LabClient = dynamic(() => import("./QuoteLab").then((m) => m.QuoteLab), {
  ssr: false,
  loading: () => <p className="ql-muted">견적서 테스트 화면을 여는 중이에요.</p>,
});
