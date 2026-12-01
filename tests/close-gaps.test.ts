import { describe, expect, it } from "vitest";
import { leaveCopy } from "@/components/cro/leave-guard";
import { skippedRowsCsv } from "@/lib/crm-deals";
import { parsePay } from "@/lib/pay-schedule";

describe("leaveCopy savedNote (의뢰자 요청서 나가기 확인, 시안 r-new leave)", () => {
  it("저장 위치 문장을 바꿀 수 있다", () => {
    const c = leaveCopy({ what: "요청서", savedAt: "2026-12-02T05:02:00Z", savedNote: "쓴 내용은 이 브라우저에 임시 저장되어 있습니다." });
    expect(c.title).toBe("작성 중인 요청서에서 나갈까요?");
    expect(c.body).toBe("14:02까지 쓴 내용은 이 브라우저에 임시 저장되어 있습니다.");
  });
  it("주지 않으면 예전 문장 그대로", () => {
    expect(leaveCopy({ what: "견적서", savedAt: "2026-12-02T05:02:00Z" }).body).toBe("14:02까지 입력한 내용은 저장되어 있습니다.");
  });
});

describe("skippedRowsCsv (엑셀 가져오기 실패한 행 내려받기, 시안 c-import part)", () => {
  it("건너뛴 줄만 엑셀 줄 번호와 이유를 붙여 원래 열 그대로 낸다", () => {
    const csv = skippedRowsCsv(["회사명", "비고"], [["가", "a"], ["", "b"], ["다, 주식회사", "c"]], [
      { line: 2, skip: null },
      { line: 3, skip: "고객사 이름이 비어 있어요" },
      { line: 4, skip: "이미 있는 고객사" },
    ]);
    expect(csv.split("\r\n")).toEqual(["엑셀 줄,이유,회사명,비고", "3,고객사 이름이 비어 있어요,,b", '4,이미 있는 고객사,"다, 주식회사",c']);
  });
});

describe("parsePay 자유 글 (견적서 지급 조건 칸, 시안 c-doc-new pay)", () => {
  it("쉼표로 이은 자유 글은 줄로 잘못 읽지 않는다", () => {
    expect(parsePay("계약 시 50%, 최종 보고서 제출 시 50%")).toEqual([]);
  });
  it("줄 형식은 그대로 읽는다", () => {
    expect(parsePay("착수금 50% 계약 시 · 잔금 50% 최종 보고서 제출 시")).toEqual([{ label: "착수금", pct: 50, when: "계약 시" }, { label: "잔금", pct: 50, when: "최종 보고서 제출 시" }]);
  });
});
