import { describe, expect, it } from "vitest";
import { CATS, DETAILS, STEP2, type Field, type Values } from "@/lib/rfq-schema";
import { detailRowsOf } from "@/lib/quote-items";
import { rfqViewOf } from "@/lib/quote-load";

/**
 * 요청서에 적은 칸이 참여한 기관이 보는 요청서에 빠짐없이 실리는지 센다.
 * 요청서 정의(DETAILS·STEP2)에 칸을 더하고 기관 화면 쪽을 잊으면 이 검사가 그 칸 이름을 대며 깨진다.
 * (PK 채혈·검체, 효력 군 구성·평가 지표, 개별 분석 시료가 기관에 안 보이던 문제, 2026-12-27)
 */
const mark = (key: string) => `표식-${key}`;
const valueOf = (f: Field, key: string): string | string[] => {
  const pick = f.options?.find((o) => !["없음", "미정", "해당 없음"].includes(o)) ?? f.options?.[0];
  if (f.type === "chips") return [pick ?? mark(key)];
  if (f.type === "select" || f.type === "radio" || f.type === "segmented") return pick ?? mark(key);
  if (f.type === "date") return "2027-03-02";
  if (f.type === "email") return "manager@test.local";
  return mark(key);
};
const shown = (v: string | string[]) => (Array.isArray(v) ? v[0] : v);

/** 기관 화면에 싣지 않는 공통 칸과 그 이유 */
const NOT_SHOWN: Record<string, string> = {
  coa: "파일은 첨부 목록으로 따로 보여 준다",
};

function viewOf(payload: Values, cats: string[], awarded: boolean) {
  const r = { rfq_no: "DC-TEST-0001", substance: "MK-1", categories: cats, company: "시험바이오", org_type: "바이오벤처", confidentiality: "일반", intent: "비교 견적", cro_count: "3곳", payload } as unknown as Parameters<typeof rfqViewOf>[0];
  const inv = { reply_by: "2027-01-20", cda_signed_at: null } as unknown as Parameters<typeof rfqViewOf>[1];
  return rfqViewOf(r, inv, [], awarded);
}

describe("요청서 칸 → 참여한 기관이 보는 요청서", () => {
  for (const cat of CATS) {
    it(`${cat}: 적은 칸이 모두 실린다`, () => {
      const payload: Values = { categories: [cat] };
      const want: [string, string][] = [];
      for (const f of DETAILS[cat]) {
        const v = valueOf(f, `${cat}.${f.id}`);
        payload[`${cat}.${f.id}`] = v;
        want.push([f.id, shown(v)]);
      }
      const text = JSON.stringify(viewOf(payload, [cat], false));
      const missing = want.filter(([, v]) => !text.includes(v)).map(([id]) => id);
      expect(missing).toEqual([]);
    });
  }

  it("공통 조건: 적은 칸이 모두 실린다 (선정된 기관 기준)", () => {
    const payload: Values = { categories: ["일반독성"] };
    const want: [string, string][] = [];
    for (const g of STEP2) for (const f of g.fields) {
      if (NOT_SHOWN[f.id]) continue;
      const v = valueOf(f, f.id);
      payload[f.id] = v;
      want.push([f.id, shown(v)]);
    }
    const text = JSON.stringify(viewOf(payload, ["일반독성"], true));
    expect(want.filter(([, v]) => !text.includes(v)).map(([id]) => id)).toEqual([]);
  });

  it("시험관리자 성명·이메일은 선정 전에는 싣지 않는다", () => {
    const payload: Values = { categories: ["일반독성"], managerName: "박시험", managerEmail: "manager@test.local" };
    const before = JSON.stringify(viewOf(payload, ["일반독성"], false));
    expect(before).not.toContain("박시험");
    expect(before).not.toContain("manager@test.local");
    expect(JSON.stringify(viewOf(payload, ["일반독성"], true))).toContain("박시험");
  });

  it("직접 적은 글의 연락처는 선정 전에는 가린다", () => {
    const cat = "기타(임상병리·조직병리 등)";
    const payload: Values = { categories: [cat], [`${cat}.desc`]: "문의는 010-1234-5678 로 주세요" };
    expect(detailRowsOf(payload, cat, (s) => s).flat().join(" ")).toContain("010-1234-5678");
    expect(JSON.stringify(viewOf(payload, [cat], false))).not.toContain("010-1234-5678");
  });

  it("행 이름이 되는 칸(시험 종류)은 상세 조건에 다시 싣지 않는다", () => {
    const rows = detailRowsOf({ "일반독성.items": ["반복투여 4주"], "일반독성.interval": "매일" }, "일반독성");
    expect(rows).toEqual([["투여 간격", "매일"]]);
  });
});
