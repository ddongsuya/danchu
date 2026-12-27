import { CATS, DETAILS, type Cat, type Values } from "./rfq-schema";

/**
 * RFQ payload → CRO 회신 표의 행.
 * CRO는 항목을 정의하지 않는다. 의뢰자가 고른 대분류와 세부 시험 종류에서 행이 자동 생성된다.
 */
/** 회신 표의 한 행 정의 (요청서에서 파생). DB 의 cro_quotes 행(lib/data.ts QuoteRow)과는 다른 것이다 */
export type QuoteLineDef = { seq: number; category: string; name: string; cond: string };

const YN_LABEL: Record<string, string> = {
  tk: "TK 병행",
  formulation: "조제물분석",
  doseRange: "용량설정",
  histopath: "조직병리",
  exposure: "노출증명",
  recovery: "회복",
};

function detail(payload: Values, cat: string, id: string): string | string[] | undefined {
  const v = payload[`${cat}.${id}`];
  return typeof v === "boolean" ? undefined : v;
}

/**
 * 동물을 쓰지 않는 시험 (Ames 등 세균·세포 시험). 동물종은 분야 단위로 고르므로 같은 분야의
 * in vivo 시험에서 고른 종이 이 행에 붙지 않게 한다 (Ames 행에 "마우스"가 붙던 문제)
 */
export function isInVitroItem(name: string): boolean {
  return /in vitro|ames|복귀돌연변이|TG\s?(471|473|487|490)\b|hERG|세포/i.test(name);
}

function condOf(payload: Values, cat: string, noSpecies = false): string {
  const parts: string[] = [];
  const model = detail(payload, cat, "method");
  if (typeof model === "string" && model.trim()) parts.push(model.trim().slice(0, 80));
  const species = noSpecies ? undefined : detail(payload, cat, "species");
  if (Array.isArray(species) && species.length) parts.push(species.join("·"));
  const recovery = detail(payload, cat, "recovery");
  if (typeof recovery === "string" && recovery && !["없음", "미정"].includes(recovery)) parts.push(`회복 ${recovery}`);
  for (const id of ["tk", "formulation", "histopath", "doseRange", "exposure"]) {
    if (detail(payload, cat, id) === "포함") parts.push(YN_LABEL[id]);
  }
  const glp = detail(payload, cat, "glpLevel");
  if (typeof glp === "string" && glp && glp !== "미정") parts.push(glp);
  return parts.join(" · ");
}

/** 시험 항목 표의 행 이름이 되는 칸. 상세 조건 줄에는 다시 싣지 않는다 */
const ROW_FIELDS = ["items", "segment"];

/**
 * 참여한 기관이 보는 분야별 상세 조건: 의뢰자가 요청서에 적은 칸 전부.
 * 보여 줄 칸을 여기서 따로 고르지 않고 요청서 정의(DETAILS)를 그대로 따른다. 요청서에 칸이 늘면 기관 화면에도 같이 나온다.
 * (condOf 가 고른 칸만 이어 PK 채혈·검체, 효력 군 구성·평가 지표, 개별 분석 시료가 기관에 안 보이던 문제, 2026-12-27)
 * text: 의뢰자가 직접 적은 글을 거르는 함수 (선정 전 연락처 가림, lib/contact-guard.ts)
 */
export function detailRowsOf(payload: Values, cat: string, text: (s: string) => string = (s) => s): [string, string][] {
  const out: [string, string][] = [];
  for (const f of DETAILS[cat as Cat] ?? []) {
    if (ROW_FIELDS.includes(f.id)) continue;
    const v = detail(payload, cat, f.id);
    const typed = f.type === "text" || f.type === "textarea";
    const val = Array.isArray(v) ? v.filter(Boolean).join(" · ") : typeof v === "string" ? (typed ? text(v.trim()) : v.trim()) : "";
    if (val) out.push([(f.label ?? f.id).replace(/\s*\(알면 선택\)$/, ""), val]);
  }
  return out;
}

/**
 * 참여 전 요약에 보여 주는 조건: 동물종 · 회복 기간 · GLP 여부만 (설계 규칙표 "참여 전에 보이는 것").
 * 시험법·질환 모델처럼 의뢰자가 직접 적는 칸과 TK·조제물분석 같은 세부 설계는 참여 뒤 요청서 전체에서 본다
 */
function summaryCondOf(payload: Values, cat: string, noSpecies = false): string {
  const parts: string[] = [];
  const species = noSpecies ? undefined : detail(payload, cat, "species");
  if (Array.isArray(species) && species.length) parts.push(species.join("·"));
  const recovery = detail(payload, cat, "recovery");
  if (typeof recovery === "string" && ["2주", "4주"].includes(recovery)) parts.push(`회복 ${recovery}`);
  const glp = detail(payload, cat, "glpLevel");
  if (glp === "GLP" || glp === "Non-GLP") parts.push(glp);
  return parts.join(" · ");
}

/** summary: 참여 전 요약용 행 (조건 칸을 동물종·회복 기간·GLP 여부로 줄인다). 행 번호·이름·분야는 같다 */
export function quoteRowsFromPayload(payload: Values, opts: { summary?: boolean } = {}): QuoteLineDef[] {
  const cats = Array.isArray(payload.categories) ? payload.categories : [];
  const rows: QuoteLineDef[] = [];
  for (const cat of cats) {
    if (!(CATS as readonly string[]).includes(cat)) continue;
    const picked = detail(payload, cat, "items") ?? detail(payload, cat, "segment");
    const names = Array.isArray(picked) && picked.length ? picked : [cat];
    for (const name of names) {
      const noSpecies = isInVitroItem(name);
      const cond = opts.summary ? summaryCondOf(payload, cat, noSpecies) : condOf(payload, cat, noSpecies);
      rows.push({ seq: rows.length + 1, category: cat, name: name === cat ? cat : name, cond });
    }
  }
  return rows;
}

/** 제출처 vs 보유 GLP 인증 → 대응 가능 여부 (비교표 경고용) */
export function glpCoverage(authorities: string[], certs: string[]): { ok: boolean; missing: string[] } {
  const need: Record<string, string> = {
    "식약처(MFDS)": "식약처(KGLP)",
    "US FDA": "US FDA GLP",
    "US EPA": "US EPA GLP",
    "기후에너지환경부·국립환경과학원": "기후에너지환경부·국립환경과학원",
    농촌진흥청: "농촌진흥청",
    농림축산검역본부: "농림축산검역본부",
    EMA: "OECD GLP",
    "PMDA(일본)": "OECD GLP",
    "NMPA(중국)": "OECD GLP",
    "OECD 국가": "OECD GLP",
  };
  const missing = authorities.map((a) => need[a]).filter((c): c is string => !!c && !certs.includes(c));
  return { ok: authorities.length > 0 && authorities.every((a) => !!need[a]) && missing.length === 0, missing: [...new Set(missing)] };
}

/**
 * 받은 요청 표의 거르기 값 (시안 v7 c-req): 동물종·GLP 여부. 참여 전 요약에 보이는 값만 쓴다 (summaryCondOf 와 같은 범위)
 */
export function summaryFacetsOf(payload: Values): { species: string[]; glp: string[] } {
  const cats = Array.isArray(payload.categories) ? payload.categories : [];
  const species = new Set<string>();
  const glp = new Set<string>();
  for (const cat of cats) {
    if (!(CATS as readonly string[]).includes(cat)) continue;
    const sp = detail(payload, cat, "species");
    if (Array.isArray(sp)) sp.forEach((x) => x && species.add(x));
    const g = detail(payload, cat, "glpLevel");
    if (g === "GLP" || g === "Non-GLP") glp.add(g);
  }
  return { species: [...species], glp: [...glp] };
}

/** 표 한 칸에 쓰는 시험 이름: 세부 시험 종류(없으면 분야), 셋째부터는 "외 n" */
export function testNamesOf(payload: Values): string {
  const names = [...new Set(quoteRowsFromPayload(payload).map((r) => r.name))];
  return names.length > 2 ? `${names.slice(0, 2).join(" · ")} 외 ${names.length - 2}` : names.join(" · ");
}
