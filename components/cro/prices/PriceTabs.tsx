import Link from "next/link";
import type { Kind } from "@/lib/kind-design";

export const PRICE_KINDS: [Kind, string][] = [["tox", "독성"], ["pd", "효력"], ["pk", "PK"], ["other", "개별 분석"]];

/** 단가표의 네 갈래. 갈래마다 견적서를 고칠 때 쓰는 가격표가 다르다 (2026-12-23) */
export function PriceTabs({ on }: { on: Kind }) {
  return (
    <nav className="seg pt4" aria-label="단가표 갈래">
      {PRICE_KINDS.map(([k, label]) => <Link key={k} href={`/cro/prices?k=${k}`} aria-current={on === k ? "page" : undefined}>{label}</Link>)}
    </nav>
  );
}
