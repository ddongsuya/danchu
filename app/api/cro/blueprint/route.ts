import { NextResponse } from "next/server";
import { sessionOrNull } from "@/lib/auth";
import { featureError } from "@/lib/plan-usage";
import { deleteRule, listRules, saveRule, setRuleStatus } from "@/lib/blueprint-db";
import { EXAMPLE_RULES } from "@/lib/blueprint-examples";
import { keepRule, rememberDismissed, setMemoryOn, usageFor } from "@/lib/quote-records-db";
import type { BpStatus } from "@/lib/blueprint";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * 우리 기관 견적 설계도 규칙 (0057, lib/blueprint). 기관 안에서만 쓴다.
 * POST { rule }                 규칙 넣기·고치기 (id 가 있으면 고치기). 직접 만든 규칙은 켜진 채로 들어간다
 * POST { examples: true }       규칙이 하나도 없을 때 예시 6개를 꺼진 채로 넣기
 * PATCH { id, status }          켜기(on)·끄기(off). 응답에 규칙마다 쓰였는지(usage)도 함께
 * PATCH { id, keep: true }      "끌까요?"에 그대로 두기. 맞는 견적이 5건 더 쌓일 때까지 다시 묻지 않는다 (0059)
 * PATCH { memory: boolean }     "AI 기억 쓰기" 켜기·끄기 (0060). 응답 { memory }
 * DELETE ?id=                   지우기. 확인 전 AI·쌓인 초안이면 버린 것으로 기억해 다시 세어도 내지 않는다
 * 응답은 언제나 기관의 규칙 전체 { rules } 다. 화면은 그대로 다시 그린다
 */
async function gate() {
  const s = await sessionOrNull("cro");
  const orgId = s?.profile.cro_org_id;
  if (!s || !orgId) return { err: NextResponse.json({ error: "권한이 없어요." }, { status: 403 }) };
  if (s.demo) return { err: NextResponse.json({ error: "미리보기에서는 저장하지 않아요." }, { status: 403 }) };
  const pe = featureError(s.org, "quote_tool");
  if (pe) return { err: NextResponse.json({ error: pe }, { status: 403 }) };
  return { orgId, userId: s.userId };
}

const all = async (orgId: string) => NextResponse.json({ rules: await listRules(orgId) });
/** 규칙과 함께 쓰였는지도. 세지 못하면 usage 없이 */
const withUsage = async (orgId: string) => {
  const rules = await listRules(orgId);
  const usage = await usageFor(orgId, rules).catch(() => undefined);
  return NextResponse.json({ rules, usage });
};

export async function POST(req: Request) {
  const g = await gate();
  if ("err" in g) return g.err;
  const body = (await req.json().catch(() => null)) as { rule?: unknown; examples?: unknown } | null;
  if (!body) return NextResponse.json({ error: "저장할 내용이 없어요." }, { status: 400 });
  if (body.examples === true) {
    if ((await listRules(g.orgId)).length > 0) return NextResponse.json({ error: "이미 규칙이 있어서 예시를 넣지 않았어요." }, { status: 409 });
    for (const r of EXAMPLE_RULES) {
      const { id: _id, ...rest } = r;
      const res = await saveRule(g.orgId, { ...rest, status: "off", origin: "manual" }, g.userId);
      if (!res.ok) return NextResponse.json({ error: res.message }, { status: 400 });
    }
    return all(g.orgId);
  }
  const res = await saveRule(g.orgId, body.rule, g.userId);
  if (!res.ok) return NextResponse.json({ error: res.message }, { status: res.code === "not_found" ? 404 : res.code === "limit" ? 409 : 400 });
  return all(g.orgId);
}

export async function PATCH(req: Request) {
  const g = await gate();
  if ("err" in g) return g.err;
  const body = (await req.json().catch(() => null)) as { id?: unknown; status?: unknown; keep?: unknown; memory?: unknown } | null;
  if (typeof body?.memory === "boolean") {
    if (!(await setMemoryOn(g.orgId, body.memory))) return NextResponse.json({ error: "AI 기억 설정을 저장하지 못했어요." }, { status: 500 });
    return NextResponse.json({ memory: body.memory });
  }
  if (typeof body?.id !== "string") return NextResponse.json({ error: "바꿀 규칙을 찾지 못했어요." }, { status: 400 });
  if (body.keep === true) {
    if (!(await keepRule(g.orgId, body.id).catch(() => false))) return NextResponse.json({ error: "켜진 규칙을 찾지 못했어요." }, { status: 404 });
    return withUsage(g.orgId);
  }
  const status = body.status;
  if (status !== "on" && status !== "off") return NextResponse.json({ error: "바꿀 규칙을 찾지 못했어요." }, { status: 400 });
  if (!(await setRuleStatus(g.orgId, body.id, status as BpStatus))) return NextResponse.json({ error: "규칙을 찾지 못했어요." }, { status: 404 });
  return withUsage(g.orgId);
}

export async function DELETE(req: Request) {
  const g = await gate();
  if ("err" in g) return g.err;
  const id = new URL(req.url).searchParams.get("id") ?? "";
  const rule = (await listRules(g.orgId)).find((r) => r.id === id);
  if (!(await deleteRule(g.orgId, id))) return NextResponse.json({ error: "규칙을 찾지 못했어요." }, { status: 404 });
  if (rule && rule.status === "draft" && rule.origin !== "manual") await rememberDismissed(g.orgId, rule).catch(() => {});
  return all(g.orgId);
}
