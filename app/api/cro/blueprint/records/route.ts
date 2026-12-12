import { NextResponse } from "next/server";
import { sessionOrNull } from "@/lib/auth";
import { featureError } from "@/lib/plan-usage";
import { currentVia } from "@/lib/agent-context";
import { listRules } from "@/lib/blueprint-db";
import { addRecords, deleteRecords, prepareRecords, previewDrafts, recordSummary, refreshDrafts } from "@/lib/quote-records-db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * 견적 설계도가 배우는 견적 이력 (0058, lib/quote-records). 기관 안에서만 쓴다.
 * GET                                  견적 이력 요약 { summary: { upload: 올린 기록, danchu: 보낸 견적서 수 } }
 * POST { mode: "preview", records }    받은 기록을 더하면 나올 초안 (저장하지 않는다). read 는 다듬은 기록 목록. 에이전트가 기관에게 보여 줄 때
 * POST { mode: "apply", records }      기록을 저장하고 다시 센다. 에이전트는 기관이 미리보기를 승인한 뒤에만
 * POST { mode: "refresh" }             다시 세기 (보낸 견적서가 늘었을 때)
 * DELETE ?id= 또는 ?all=1              올린 기록 지우고 다시 세기
 * 원본 파일은 받지 않는다. 기록은 시험 구성·조건·더한 항목만 담고, 이름에서 의뢰사를 가린다.
 */
async function gate(): Promise<{ err: Response } | { err?: undefined; orgId: string; userId: string }> {
  const s = await sessionOrNull("cro");
  const orgId = s?.profile.cro_org_id;
  if (!s || !orgId) return { err: NextResponse.json({ error: "권한이 없어요." }, { status: 403 }) };
  if (s.demo) return { err: NextResponse.json({ error: "미리보기에서는 저장하지 않아요." }, { status: 403 }) };
  const pe = featureError(s.org, "quote_tool");
  if (pe) return { err: NextResponse.json({ error: pe }, { status: 403 }) };
  return { orgId, userId: s.userId };
}

const fail = (e: unknown) => NextResponse.json({ error: e instanceof Error ? e.message : "처리하지 못했어요." }, { status: 500 });

export async function GET(): Promise<Response> {
  const g = await gate();
  if (g.err) return g.err;
  try {
    return NextResponse.json({ summary: await recordSummary(g.orgId) });
  } catch (e) { return fail(e); }
}

export async function POST(req: Request): Promise<Response> {
  const g = await gate();
  if (g.err) return g.err;
  const body = (await req.json().catch(() => null)) as { mode?: unknown; records?: unknown } | null;
  try {
    if (body?.mode === "refresh") {
      const r = await refreshDrafts(g.orgId, g.userId);
      return NextResponse.json({ refresh: r, summary: await recordSummary(g.orgId), rules: await listRules(g.orgId) });
    }
    if (body?.mode !== "preview" && body?.mode !== "apply") return NextResponse.json({ error: "mode 는 preview · apply · refresh 가운데 하나예요." }, { status: 400 });
    const { records, skipped } = await prepareRecords(g.orgId, body.records);
    if (records.length === 0) return NextResponse.json({ error: "시험이 든 견적 기록이 없어요.", skipped }, { status: 400 });
    if (body.mode === "preview") {
      const r = await previewDrafts(g.orgId, records);
      return NextResponse.json({ preview: true, ...r, read: records.map((x) => ({ label: x.label, quotedOn: x.quotedOn, tests: x.tests.length })), skipped });
    }
    const res = await addRecords(g.orgId, records, currentVia(), g.userId);
    if (!res.ok) return NextResponse.json({ error: res.message }, { status: res.code === "limit" ? 409 : 500 });
    return NextResponse.json({ added: res.added, skipped, refresh: res.refresh, summary: await recordSummary(g.orgId), rules: await listRules(g.orgId) });
  } catch (e) { return fail(e); }
}

export async function DELETE(req: Request): Promise<Response> {
  const g = await gate();
  if (g.err) return g.err;
  const sp = new URL(req.url).searchParams;
  const id = sp.get("all") === "1" ? "all" : sp.get("id") ?? "";
  try {
    const r = await deleteRecords(g.orgId, id, g.userId);
    if (!r) return NextResponse.json({ error: "기록을 찾지 못했어요." }, { status: 404 });
    return NextResponse.json({ refresh: r, summary: await recordSummary(g.orgId), rules: await listRules(g.orgId) });
  } catch (e) { return fail(e); }
}
