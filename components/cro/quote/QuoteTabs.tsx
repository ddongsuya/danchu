import Link from "next/link";

/** 견적서 설정 탭 (0057): 양식과 계산 규칙 | 견적 설계도 */
export function QuoteTabs({ at }: { at: "style" | "blueprint" }) {
  return (
    <nav className="qtabs" aria-label="견적서 설정">
      <Link href="/cro/docs/style" aria-current={at === "style" ? "page" : undefined}>양식과 계산 규칙</Link>
      <Link href="/cro/docs/blueprint" aria-current={at === "blueprint" ? "page" : undefined}>견적 설계도</Link>
    </nav>
  );
}
