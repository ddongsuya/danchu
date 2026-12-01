import { DelayedSkeleton } from "@/components/ui/DelayedSkeleton";

/** 계약서(안) 뼈대: 제목 · 문서 한 장 · 오른쪽 지급 칸 (시안 r-contract~load) */
export default function Loading() {
  return (
    <DelayedSkeleton label="계약서 불러오는 중">
      <div className="skel">
        <div className="skel__bar skel__bar--title" />
        <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 300px)", gap: 20 }}>
          <div className="skel__bar" style={{ height: 640 }} />
          <div className="skel__bar" style={{ height: 220 }} />
        </div>
      </div>
    </DelayedSkeleton>
  );
}
