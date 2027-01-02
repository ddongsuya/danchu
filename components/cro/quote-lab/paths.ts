import type { Screen } from "@/lib/quote-lab/situations";

export const LAB = "/design-preview/quote-lab";
export const labHref = (sid: string, v: Screen) => `${LAB}?s=${sid}&v=${v}`;
