import { afterEach, describe, expect, it, vi } from "vitest";
import { postJson, sendKeyFor } from "@/components/ui/send-result";

afterEach(() => vi.unstubAllGlobals());
const reply = (r: () => Response | Promise<Response>) => vi.stubGlobal("fetch", vi.fn(async () => r()));

describe("보내기 결과: 거절과 응답 없음", () => {
  it("연결이 끊기면 처리 여부를 모른다", async () => {
    reply(() => { throw new TypeError("Failed to fetch"); });
    expect(await postJson("/x", {})).toMatchObject({ ok: false, unknown: true });
  });
  it("본문 없는 5xx 와 끊긴 성공 응답도 모른다", async () => {
    reply(() => new Response("<html>", { status: 502 }));
    expect((await postJson("/x", {})).unknown).toBe(true);
    reply(() => new Response("", { status: 200 }));
    expect(await postJson("/x", {})).toMatchObject({ ok: false, unknown: true });
  });
  it("서버가 이유를 쓴 거절은 거절이다", async () => {
    reply(() => Response.json({ error: "이미", code: "exists" }, { status: 409 }));
    expect(await postJson("/x", {})).toMatchObject({ ok: false, unknown: false, data: { code: "exists" } });
    reply(() => Response.json({ error: "저장 실패" }, { status: 500 }));
    expect((await postJson("/x", {})).unknown).toBe(false);
  });
  it("같은 내용은 같은 열쇠, 고치면 새 열쇠", () => {
    const a = sendKeyFor(undefined, { x: 1 });
    expect(sendKeyFor(a, { x: 1 })).toBe(a);
    expect(sendKeyFor(a, { x: 2 }).key).not.toBe(a.key);
  });
});
