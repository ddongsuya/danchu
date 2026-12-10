import Link from "next/link";

/** 견적서 툴 안의 화면 전환 (표준 시험 | 단가표·계산 규칙) */
export function QuoteTabs({ current, hrefs }: { current: "studies" | "pricing"; hrefs?: { studies: string; pricing: string } }) {
  const h = hrefs ?? { studies: "/cro/quote", pricing: "/cro/quote/pricing" };
  return (
    <nav className="chips" aria-label="견적서 설정">
      <Link className="chip" href={h.studies} aria-current={current === "studies" ? "page" : undefined}>표준 시험</Link>
      <Link className="chip" href={h.pricing} aria-current={current === "pricing" ? "page" : undefined}>단가표·계산 규칙</Link>
    </nav>
  );
}
