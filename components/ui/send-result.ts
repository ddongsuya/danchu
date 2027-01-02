/**
 * 한 번만 처리돼야 하는 보내기(선정·2차 상세 조건·요청서 접수)의 결과 구분.
 * 서버가 이유를 들어 거절한 것과 응답을 받지 못한 것은 다르다. 응답이 없으면 처리됐을 수도 있으니
 * "안 됐어요, 그대로예요"라고 말하지 않고, 다시 보내도 두 번 처리되지 않게 한다.
 */
import { LONG_ACTION_TIMEOUT_MS } from "./toast-queue";

export type SendResult<T> = { ok: boolean; status: number; data: T & { error?: string; code?: string }; /** 처리됐는지 알 수 없음 */ unknown: boolean };

export async function postJson<T = object>(url: string, body: unknown): Promise<SendResult<T>> {
  type D = SendResult<T>["data"];
  try {
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(LONG_ACTION_TIMEOUT_MS) });
    const data = (await res.json().catch(() => null)) as D | null;
    // 본문이 없는 성공·5xx 는 중간에 끊긴 것이다. 서버가 쓴 error 가 있으면 거절로 본다
    const unknown = data === null ? res.ok || res.status >= 500 : res.status >= 500 && !data.error;
    return { ok: res.ok && data !== null, status: res.status, data: data ?? ({} as D), unknown };
  } catch {
    return { ok: false, status: 0, data: {} as D, unknown: true };
  }
}

export type SendKey = { key: string; sig: string };

/** 같은 내용을 다시 보낼 때는 같은 열쇠, 내용을 고쳤으면 새 열쇠 */
export function sendKeyFor(prev: SendKey | undefined, content: unknown): SendKey {
  const s = JSON.stringify(content);
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = (h * 33 + s.charCodeAt(i)) | 0;
  const sig = `${s.length}.${h >>> 0}`;
  return prev?.key && prev.sig === sig ? prev : { key: crypto.randomUUID(), sig };
}
