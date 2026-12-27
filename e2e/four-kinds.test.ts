import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { inclKeysFor } from "@/lib/cro-data";
import { CRO_TERMS_VERSION } from "@/lib/request-policy";
import { DETAIL_CHANGE, KIND_LABEL, QUESTIONS, REPLIES, REQUESTER_PRIVATE, REQUESTS, type Kind } from "./fixtures";

/**
 * 네 갈래(독성·효력·PK·개별 분석) 가상 요청을 실제 앱 API 로 요청부터 계약 확인까지 밀어 보는 검사.
 * 로컬 시험 서버 전용이다: `npm run e2e` (Next 서버와 로컬 Supabase 가 떠 있어야 한다. 기본 http://localhost:3200, E2E_BASE 로 바꾼다).
 * 돌릴 때마다 새 요청 4건이 로컬 DB 에 남는다. 가상 데이터로도 쓴다:
 *   E2E_SEED=1 이면 갈래마다 다른 단계에서 멈춘다 (독성 = 비교표 공개, 효력 = 2차 요청 보냄, PK = 선정, 개별 분석 = 계약 확인).
 * 운영 DB 로는 돌지 않는다 (아래 로컬 주소 검사). CI 의 `npm test` 에는 들어가지 않는다 (vitest.e2e.config.mts).
 */
const BASE = process.env.E2E_BASE ?? "http://localhost:3200";
const PW = "Test1234!x";
const env = Object.fromEntries(
  fs.readFileSync(path.join(process.cwd(), ".env.local"), "utf8").split("\n").filter((l) => l.includes("=")).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).replace(/^"|"$/g, "")]),
);
const LOCAL = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/;
if (!LOCAL.test(BASE) || !LOCAL.test(env.SUPABASE_URL ?? "")) throw new Error("로컬 시험 서버에서만 돌려요 (E2E_BASE, .env.local 의 SUPABASE_URL 확인)");
const admin = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });

type Res = { status: number; text: string; json: Record<string, unknown> };
type Call = (method: string, p: string, body?: unknown) => Promise<Res>;
const parse = async (r: Response): Promise<Res> => {
  const text = await r.text();
  let json: Record<string, unknown> = {};
  try { json = JSON.parse(text); } catch { /* HTML */ }
  return { status: r.status, text, json };
};
const clearLimits = () => admin.from("rate_limits").delete().not("key", "is", null);

/** 웹 세션 (쿠키) */
async function session(email: string): Promise<Call> {
  await clearLimits();
  const r = await fetch(`${BASE}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: PW }) });
  if (!r.ok) throw new Error(`로그인 실패 ${email} ${r.status}`);
  const cookie = r.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
  return async (method, p, body) => parse(await fetch(`${BASE}${p}`, { method, headers: { cookie, "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body), redirect: "manual" }));
}
/** 에이전트 연동 (/api/agent/act) */
async function agent(email: string): Promise<(action: string, rfqNo: string | null, body?: unknown) => Promise<Res>> {
  const t = (await (await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/token?grant_type=password`, { method: "POST", headers: { apikey: env.NEXT_PUBLIC_SUPABASE_ANON_KEY, "content-type": "application/json" }, body: JSON.stringify({ email, password: PW }) })).json()) as { access_token?: string };
  if (!t.access_token) throw new Error(`에이전트 토큰 실패 ${email}`);
  return async (action, rfqNo, body = {}) => parse(await fetch(`${BASE}/api/agent/act`, { method: "POST", headers: { authorization: `Bearer ${t.access_token}`, "content-type": "application/json" }, body: JSON.stringify({ action, ...(rfqNo ? { rfqNo } : {}), body }) }));
}
const ok = (label: string, r: Res) => {
  if (r.status !== 200) throw new Error(`${label}: ${r.status} ${r.text.slice(0, 300)}`);
  return r.json;
};
const days = (n: number) => new Date(Date.now() + n * 864e5).toLocaleDateString("sv-SE", { timeZone: "Asia/Seoul" });

const STEPS = ["delivered", "qna", "compared", "detail_sent", "detail_replied", "selected", "contract"] as const;
type Step = (typeof STEPS)[number];
const SEED_STOP: Record<Kind, Step> = { tox: "compared", pd: "detail_sent", pk: "selected", other: "contract" };
const SEED = process.env.E2E_SEED === "1";

type Cro = { email: string; orgId: string; inviteId: string; token: string; call: Call };

for (const kind of ["tox", "pd", "pk", "other"] as Kind[]) {
  const last: Step = SEED ? SEED_STOP[kind] : "contract";
  const runs = (s: Step) => STEPS.indexOf(s) <= STEPS.indexOf(last);
  const payload: Record<string, unknown> = { ...REQUESTS[kind], replyBy: days(20) };
  const cats = payload.categories as string[];
  const q = QUESTIONS[kind];

  describe(`${KIND_LABEL[kind]} 요청: 요청서부터 ${last === "contract" ? "계약 확인" : last}까지`, () => {
    let req: Call;
    let no = "";
    let rfqId = "";
    let cros: Cro[] = [];
    const rfq = async () => (await admin.from("rfq_requests").select("status, compared_at, selected_quote_id").eq("id", rfqId).single()).data!;
    const quoteOf = async (c: Cro) => (await admin.from("cro_quotes").select("id, revision, total_amount").eq("invite_id", c.inviteId).single()).data!;
    const view = async (c: Cro) => ok("기관 요청서", await c.call("GET", `/api/quote/${c.token}`)) as { rfq: { rows: { seq: number; name: string }[] }; draft?: { items?: Record<string, unknown>[] } };
    /** 이 요청에서 생긴 기관 안건의 다음 할 일 (기관 에이전트 brief). 안건이 없으면 undefined, 할 일이 없으면 null */
    const dealNext = async (c: Cro): Promise<string | null | undefined> => {
      const found: { next?: string | null }[] = [];
      const walk = (x: unknown) => {
        if (Array.isArray(x)) x.forEach(walk);
        else if (x && typeof x === "object") {
          const o = x as Record<string, unknown>;
          if (o.danchuNo === no && "next" in o) found.push(o as { next?: string | null });
          Object.values(o).forEach(walk);
        }
      };
      walk(ok("기관 에이전트 brief", await (await agent(c.email))("brief", null)));
      return found.length ? found[0].next ?? null : undefined;
    };

    it("의뢰자가 요청서를 내고 참여 안내가 간다", async () => {
      req = await session("req@test.local");
      no = String(ok("요청", await req("POST", "/api/rfq", { payload, files: [] })).rfqNo);
      ok("시작", await req("POST", `/api/rfq/${no}/start`, {}));
      const { data: r } = await admin.from("rfq_requests").select("id").eq("rfq_no", no).single();
      rfqId = r!.id;
      const { data: invites } = await admin.from("rfq_invites").select("id, token, cro_org_id").eq("rfq_id", rfqId);
      const { data: profiles } = await admin.from("profiles").select("email, cro_org_id").like("email", "test-cro%@test.local").in("cro_org_id", (invites ?? []).map((i) => i.cro_org_id));
      const picked = (profiles ?? []).sort((a, b) => a.email.localeCompare(b.email)).slice(0, 2);
      expect(picked.length, "참여 안내를 받은 테스트 기관이 2곳 이상이어야 해요").toBe(2);
      cros = [];
      for (const p of picked) {
        const inv = invites!.find((i) => i.cro_org_id === p.cro_org_id)!;
        cros.push({ email: p.email, orgId: p.cro_org_id, inviteId: inv.id, token: inv.token, call: await session(p.email) });
      }
    });

    it("기관 두 곳이 참여하고, 요청서에 적은 조건이 기관 화면에 전부 보인다", async () => {
      for (const c of cros) ok("참여", await c.call("POST", `/api/quote/${c.token}/join`, { agree: true, terms: CRO_TERMS_VERSION }));
      for (const c of cros) {
        const text = JSON.stringify(await view(c));
        const missing = Object.entries(payload)
          .filter(([k]) => cats.some((cat) => k.startsWith(`${cat}.`)))
          .flatMap(([k, v]) => (Array.isArray(v) ? v : [v]).map((x) => [k, String(x)] as const))
          .filter(([, v]) => !text.includes(v) && !text.includes(JSON.stringify(v).slice(1, -1)))
          .map(([k, v]) => `${k}=${v}`);
        expect(missing, "기관 화면에 안 보이는 요청 조건").toEqual([]);
        // 선정 전에는 의뢰자 회사·담당자·연락처가 기관에 보이지 않는다
        expect(REQUESTER_PRIVATE.filter((v) => text.includes(v))).toEqual([]);
      }
    });

    it.runIf(runs("qna"))("기관이 묻고 의뢰자가 답한다", async () => {
      const a = cros[0];
      const id = String(ok("기관 질의", await a.call("POST", `/api/quote/${a.token}/qna`, { action: "ask", topic: "terms", body: q.cro })).id);
      expect(await dealNext(a), "참여한 요청이 기관 안건으로 생긴다").not.toBeUndefined();
      ok("의뢰자 답변", await req("POST", `/api/rfq/${no}/qna`, { action: "answer", questionId: id, answer: q.croAnswer, scope: "private" }));
      const { data } = await admin.from("rfq_questions").select("answered_at").eq("id", id).single();
      expect(data?.answered_at).toBeTruthy();
    });

    it.runIf(runs("compared"))("두 곳이 견적을 내면 비교표가 열린다", async () => {
      // 참여 결정 기한이 지나야 "참여 기관 모두 제출"로 열린다. 로컬 DB 에서 기한만 과거로 옮긴다
      await admin.from("rfq_requests").update({ join_by: new Date(Date.now() - 36e5).toISOString() }).eq("id", rfqId);
      for (const [i, c] of cros.entries()) {
        const g = await view(c);
        const [amounts, weeks] = REPLIES[kind][i];
        const items = g.rfq.rows.map((row, n) => {
          const d = (g.draft?.items ?? []).find((x) => x.seq === row.seq) ?? {};
          return { seq: row.seq, avail: "가능", amount: String(amounts[Math.min(n, amounts.length - 1)]), weeks: String(weeks), reason: "", design: d.design ?? {}, source: d.source ?? "manual", checks: [], unit: "total", unitPrice: "", sampleCount: "", reportWeeks: "2", translationWeeks: "", afterSeqs: d.afterSeqs ?? [] };
        });
        const common = { payTerms: "착수금 30% 계약 시 · 중도금 40% 중간 보고서 제출 시 · 잔금 30% 최종 보고서 제출 시", reportLang: "국문", substanceQty: "", includes: inclKeysFor(cats).slice(0, 4 - i), startDate: days(30), validUntil: days(90) };
        ok(`견적 제출 ${c.email}`, await c.call("POST", `/api/quote/${c.token}`, { items, note: "", common, steps: [] }));
      }
      const r = await rfq();
      expect(r.status).toBe("compared");
      expect(r.compared_at).toBeTruthy();
      const cmp = ok("에이전트 비교표", await (await agent("req@test.local"))("compare_view", no));
      expect(JSON.stringify(cmp)).toContain(String(REPLIES[kind][0][0][0]));
    });

    it.runIf(runs("compared"))("의뢰자가 물으면 기관 안건에 다음 할 일이 뜨고, 답하면 사라진다", async () => {
      const a = cros[0];
      const id = String(ok("의뢰자 질의", await req("POST", `/api/rfq/${no}/qna`, { action: "ask", inviteId: a.inviteId, topic: "quote", body: q.sponsor })).id);
      expect(await dealNext(a)).toContain("의뢰자 질의 답하기");
      if (SEED && kind === "tox") return; // 가상 데이터: 답할 질의가 남은 상태로 둔다
      ok("기관 답변", await a.call("POST", `/api/quote/${a.token}/qna`, { action: "answer", questionId: id, answer: q.sponsorAnswer }));
      expect(await dealNext(a)).toBeNull();
    });

    it.runIf(runs("detail_sent"))("의뢰자가 갈래의 조건을 바꿔 2차 상세 견적을 요청한다", async () => {
      const a = cros[0];
      const [field, value] = DETAIL_CHANGE[kind];
      ok("2차 요청", await req("POST", `/api/rfq/${no}/detail`, { quoteIds: [(await quoteOf(a)).id], replyBy: days(7), detail: { [field]: value }, note: "나머지 조건은 1차와 같아요." }));
      expect(await dealNext(a)).toContain("2차 견적 쓰기");
      const dv = await a.call("GET", `/cro/r/${a.inviteId}/detail`);
      expect(dv.text.includes(value) || dv.text.includes(JSON.stringify(value).slice(1, -1)), "기관이 보는 2차 요청 화면에 바뀐 조건").toBe(true);
    });

    it.runIf(runs("detail_replied"))("기관이 2차 견적을 낸다", async () => {
      const a = cros[0];
      const g = await view(a);
      const [amounts, weeks] = REPLIES[kind][0];
      const items = g.rfq.rows.map((row, n) => ({ seq: row.seq, amount: Math.round(amounts[Math.min(n, amounts.length - 1)] * 1.05) }));
      ok("2차 회신", await a.call("POST", `/api/quote/${a.token}/detail`, { mode: "revise", totalWeeks: weeks + 1, items, note: "바뀐 조건을 반영했어요." }));
      const { data } = await admin.from("rfq_detail_targets").select("status, total_amount").eq("invite_id", a.inviteId).single();
      expect(data?.status).toBe("submitted");
      expect(data?.total_amount).toBe(items.reduce((s, it) => s + it.amount, 0));
      expect(await dealNext(a)).toBeNull();
    });

    it.runIf(runs("selected"))("선정하면 계약서(안) 별표에 2차에서 바꾼 조건이 실리고 기관에 의뢰자가 보인다", async () => {
      const a = cros[0];
      const qa = await quoteOf(a);
      ok("선정", await req("POST", `/api/rfq/${no}/select`, { quoteId: qa.id, revision: qa.revision, reasons: ["견적 조건", "일정"] }));
      expect((await rfq()).status).toBe("selected");
      const { data: award } = await admin.from("rfq_awards").select("id").eq("rfq_id", rfqId).single();
      ok("기관이 계약서(안) 보냄", await a.call("POST", `/api/awards/${award!.id}/contract-draft`));
      const draft = JSON.stringify(ok("에이전트 계약서(안)", await (await agent("req@test.local"))("contract_draft_view", no)));
      const value = DETAIL_CHANGE[kind][1];
      expect(draft.includes(value) || draft.includes(JSON.stringify(value).slice(1, -1)), "계약서(안) 별표의 2차 조건").toBe(true);
      expect(JSON.stringify(await view(a))).toContain(REQUESTER_PRIVATE[0]);
    });

    it.runIf(runs("contract"))("기관이 계약 체결을 보고하고 의뢰자가 확인한다", async () => {
      const a = cros[0];
      const { data: award } = await admin.from("rfq_awards").select("id").eq("rfq_id", rfqId).single();
      const { data: t } = await admin.from("rfq_detail_targets").select("total_amount").eq("invite_id", a.inviteId).single();
      ok("계약 보고", await a.call("POST", `/api/awards/${award!.id}/contract`, { date: days(0), amount: String(t!.total_amount) }));
      ok("계약 확인", await req("POST", `/api/rfq/${no}/contract`, { action: "confirm" }));
      const { data: done } = await admin.from("rfq_awards").select("contract_status").eq("id", award!.id).single();
      expect(done?.contract_status).toBe("signed");
    });
  });
}
