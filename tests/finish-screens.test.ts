import { describe, expect, it } from "vitest";
import { monthsBetween, reportExtras, type QuoteUnit } from "@/lib/crm-analysis";

const unit = (key: string, sentAt: string, o: Partial<QuoteUnit> = {}): QuoteUnit => ({ key, dealId: null, companyId: null, contactId: null, sentAt, selected: false, contracted: false, wonSum: 0, ...o }) as QuoteUnit;

describe("분석 화면 (시안 c-reports)", () => {
  it("기간 안의 달을 오래된 달부터, 해를 넘겨도", () => {
    expect(monthsBetween("2027-05-01", "2027-07-14")).toEqual(["2027-05", "2027-06", "2027-07"]);
    expect(monthsBetween("2026-12-01", "2027-01-31")).toEqual(["2026-12", "2027-01"]);
    expect(monthsBetween("2027-07-01", "2027-07-14")).toEqual(["2027-07"]);
  });

  it("담당 영업별 · 달별로 나누고 담당 없음은 맨 뒤", () => {
    const deals = [
      { id: "d1", owner: "m1", status: "won", created_at: "2027-06-01T00:00:00Z", closed_at: "2027-06-21T00:00:00Z" },
      { id: "d2", owner: "m2", status: "open", created_at: "2027-06-01T00:00:00Z", closed_at: null },
      { id: "d3", owner: "m1", status: "lost", created_at: "2027-06-01T00:00:00Z", closed_at: "2027-07-01T00:00:00Z" },
    ];
    const units = [
      unit("d1", "2027-06-05T01:00:00Z", { dealId: "d1", selected: true, wonSum: 100 }),
      unit("d2", "2027-07-02T01:00:00Z", { dealId: "d2" }),
      unit("d3", "2027-07-03T01:00:00Z", { dealId: "d3" }),
      unit("q:x", "2027-07-04T01:00:00Z"),
    ];
    const r = reportExtras({ units, deals, from: "2027-05-01", to: "2027-07-14" });
    expect(r.byOwner).toEqual([
      { id: "m1", sent: 2, selected: 1, wonSum: 100 },
      { id: "m2", sent: 1, selected: 0, wonSum: 0 },
      { id: null, sent: 1, selected: 0, wonSum: 0 },
    ]);
    expect(r.monthly).toEqual([{ ym: "2027-05", sent: 0, selected: 0 }, { ym: "2027-06", sent: 1, selected: 1 }, { ym: "2027-07", sent: 3, selected: 0 }]);
    expect(r.avgWinDays).toBe(20);
  });

  it("기간 안에 수주로 끝난 안건이 없으면 평균 수주 기간은 없음", () => {
    expect(reportExtras({ units: [], deals: [{ id: "d", owner: null, status: "won", created_at: "2027-01-01T00:00:00Z", closed_at: "2027-02-01T00:00:00Z" }], from: "2027-07-01", to: "2027-07-14" }).avgWinDays).toBeNull();
  });
});

describe("검색 0건 문구의 와/과", () => {
  it("받침과 숫자 읽는 소리로 고른다", async () => {
    const { quotedWa } = await import("@/lib/cro-due");
    expect(quotedWa("예시 제약 하")).toBe("'예시 제약 하'와");
    expect(quotedWa("KR-0932")).toBe("'KR-0932'와");
    expect(quotedWa("DC-2027-0010")).toBe("'DC-2027-0010'과");
    expect(quotedWa("반복투여 ")).toBe("'반복투여'와");
    expect(quotedWa("랫드 13")).toBe("'랫드 13'과");
    expect(quotedWa("독성")).toBe("'독성'과");
  });
});

describe("일정 겹침 안내 (시안 c-cal-new~clash)", () => {
  it("같은 날 시간이 겹치면 알리고, 자기 자신과 끝난 뒤 시작은 겹침이 아니다", async () => {
    const { hasClash } = await import("@/lib/crm-shape");
    const busy = [{ id: "e1", date: "2027-07-15", start: "14:00", end: "15:00" }, { id: "e2", date: "2027-07-15", start: "17:00", end: null }];
    expect(hasClash(busy, { date: "2027-07-15", start: "14:30", end: "15:30" })).toBe(true);
    expect(hasClash(busy, { date: "2027-07-15", start: "15:00", end: "16:00" })).toBe(false);
    expect(hasClash(busy, { date: "2027-07-15", start: "17:30", end: "" })).toBe(true);
    expect(hasClash(busy, { date: "2027-07-16", start: "14:00", end: "15:00" })).toBe(false);
    expect(hasClash(busy, { date: "2027-07-15", start: "14:00", end: "15:00" }, "e1")).toBe(false);
  });
});

describe("규칙 추가 단가 칸 (시안 c-rule-new~ferr)", () => {
  it("숫자가 아니면 숫자만, 비거나 0이면 입력해 달라고", async () => {
    const { ruleAmountError } = await import("@/lib/cro-due");
    expect(ruleAmountError("이백만")).toBe("숫자만 입력해 주세요.");
    expect(ruleAmountError("")).toBe("단가를 입력해 주세요.");
    expect(ruleAmountError("0")).toBe("단가를 입력해 주세요.");
    expect(ruleAmountError("2,000,000")).toBeNull();
  });
});

describe("계약서(안) 오른쪽 제4조 지급 줄 (시안 r-contract)", () => {
  it("회신의 지급 조건 줄을 계약 금액으로 나누고, 읽지 못하면 빈 배열", async () => {
    const { payLines: payRowsOf } = await import("@/lib/contract-draft");
    expect(payRowsOf("착수금 50% 계약 시 · 잔금 50% 최종 보고서 제출 시", 24_000_000)).toEqual([
      { label: "착수금", pct: 50, when: "계약 시", amount: 12_000_000 },
      { label: "잔금", pct: 50, when: "최종 보고서 제출 시", amount: 12_000_000 },
    ]);
    expect(payRowsOf("협의 후 결정", 24_000_000)).toEqual([]);
    expect(payRowsOf(null, 1)).toEqual([]);
  });
});

describe("시범 운영 중 참여 (시안 a-r-contract 확인창 성사 수수료 0원)", () => {
  it("서울 날짜로 2027-06-01 ~ 2027-12-31 참여만 참", async () => {
    const { joinedInPilot } = await import("@/lib/billing");
    expect(joinedInPilot("2027-07-07T01:00:00Z")).toBe(true);
    expect(joinedInPilot("2027-05-31T16:00:00Z")).toBe(true); // 서울 6월 1일 01:00
    expect(joinedInPilot("2027-05-31T14:00:00Z")).toBe(false);
    expect(joinedInPilot("2028-01-01T00:00:00Z")).toBe(false);
    expect(joinedInPilot(null)).toBe(false);
  });
});
