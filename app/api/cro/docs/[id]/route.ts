import { NextResponse } from "next/server";
import { sessionOrNull } from "@/lib/auth";
import { copyDoc, deleteDoc, loadDoc, restoreDoc, reviseDoc, saveDoc, startRound2 } from "@/lib/quote-doc-db";
import { featureError } from "@/lib/plan-usage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

async function org() {
  const s = await sessionOrNull("cro");
  return s?.profile.cro_org_id && !featureError(s.org, "quote_tool") ? { s, orgId: s.profile.cro_org_id } : null;
}
const denied = () => NextResponse.json({ error: "권한이 없어요." }, { status: 403 });

/** GET — 견적서 한 부 */
export async function GET(_req: Request, { params }: Ctx) {
  const o = await org();
  if (!o) return denied();
  const got = await loadDoc(o.orgId, (await params).id);
  if (!got) return NextResponse.json({ error: "견적서를 찾지 못했어요." }, { status: 404 });
  return NextResponse.json(got);
}

/** PUT { client, substance, issuedOn, validUntil, memo, revNote?, data } — 자동 저장. 보낸 판이면 409 locked (수정본을 만든 뒤 고친다) */
export async function PUT(req: Request, { params }: Ctx) {
  const o = await org();
  if (!o) return denied();
  const body = await req.json().catch(() => null);
  if (!body) return NextResponse.json({ error: "저장할 내용이 없어요." }, { status: 400 });
  // 판 고르기는 Pro(branding). 잠겨 있으면 견적서별 판을 지운다
  if (featureError(o.s.org, "branding") && body.data && typeof body.data === "object") body.data = { ...body.data, layout: null };
  const r = await saveDoc(o.orgId, (await params).id, body);
  if (!r.ok) return NextResponse.json({ error: r.error, locked: r.locked || undefined }, { status: r.locked ? 409 : 500 });
  return NextResponse.json({ ok: true, updatedAt: r.updatedAt });
}

/** POST { action: "revise" } — 수정본 만들기 (0056, 지금 판 보관 뒤 다음 판). { action: "copy" } — 복제. { action: "round2" } — 1차 견적서의 다음 판(-2)을 열어 2차 조건으로 달라진 줄만 다시 계산. { action: "restore" } — 지운 견적서 되살리기 (0053) */
export async function POST(req: Request, { params }: Ctx) {
  const o = await org();
  if (!o) return denied();
  const b = (await req.json().catch(() => ({}))) as { action?: unknown };
  if (b.action === "revise") {
    const r = await reviseDoc(o.orgId, (await params).id, o.s.userId);
    return r.ok ? NextResponse.json({ ok: true, rev: r.rev }) : NextResponse.json({ error: r.error }, { status: 500 });
  }
  if (b.action === "restore") {
    const r = await restoreDoc(o.orgId, (await params).id);
    return r.ok ? NextResponse.json({ ok: true, id: (await params).id }) : NextResponse.json({ error: r.error }, { status: 409 });
  }
  if (b.action !== "copy" && b.action !== "round2") return NextResponse.json({ error: "알 수 없는 요청이에요." }, { status: 400 });
  const r = await (b.action === "round2" ? startRound2(o.orgId, o.s.org?.name ?? "", o.s.userId, (await params).id) : copyDoc(o.orgId, o.s.userId, (await params).id));
  if (!r.id) return NextResponse.json({ error: r.error }, { status: 500 });
  return NextResponse.json({ ok: true, id: r.id });
}

/** DELETE — 지운 견적서로 옮김 (30일 동안 되살릴 수 있음, 0053) */
export async function DELETE(_req: Request, { params }: Ctx) {
  const o = await org();
  if (!o) return denied();
  const ok = await deleteDoc(o.orgId, (await params).id, o.s.userId);
  return ok ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "삭제하지 못했어요." }, { status: 500 });
}
