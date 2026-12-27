import { analysisOf } from "./analysis";
import type { CatalogRow } from "./catalog";

/** 지금 시험 표준에 적힌 개별 분석 금액 (분석 항목 단가를 정하기 전의 1식·검체당 금액) */
export type NowPrice = { key: string; line: string | null; item: string; price: number; perSample: boolean };
export const nowPrices = (rows: readonly CatalogRow[]): NowPrice[] => rows.flatMap((r) => { const a = analysisOf(r.item_key), p = r.std_price ?? r.price_min; return a && p != null ? [{ key: a.key, line: a.focus?.[0] ?? null, item: r.item, price: p, perSample: r.unit === "per_sample" }] : []; });
