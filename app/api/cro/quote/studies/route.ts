import { NextResponse } from "next/server";
import { sessionOrNull } from "@/lib/auth";
import { loadStudies, saveStudy } from "@/lib/quote-studies-db";
import { cleanStudyPatch } from "@/lib/quote-studies";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET — 내 기관의 표준 시험 목록 */
export async function GET() {
  const s = await sessionOrNull("cro");
  if (!s || !s.profile.cro_org_id) return NextResponse.json({ error: "권한이 없습니다." }, { status: 403 });
  return NextResponse.json({ studies: await loadStudies(s.profile.cro_org_id) });
}

/** POST { id, patch } — 한 조합의 견적용 칸 저장. 저장한 행을 돌려준다 */
export async function POST(req: Request) {
  const s = await sessionOrNull("cro");
  if (!s || !s.profile.cro_org_id) return NextResponse.json({ error: "권한이 없습니다." }, { status: 403 });
  const b = (await req.json().catch(() => ({}))) as { id?: unknown; patch?: unknown };
  if (typeof b.id !== "string" || !/^[0-9a-f-]{36}$/.test(b.id)) return NextResponse.json({ error: "저장할 시험을 찾지 못했습니다." }, { status: 400 });
  const { patch, errors } = cleanStudyPatch(b.patch);
  if (errors.length) return NextResponse.json({ error: errors[0], errors }, { status: 400 });
  const r = await saveStudy(s.profile.cro_org_id, b.id, patch);
  if (r.error) return NextResponse.json({ error: r.error }, { status: 500 });
  if (!r.study) return NextResponse.json({ error: "저장할 시험을 찾지 못했습니다." }, { status: 404 });
  return NextResponse.json({ ok: true, study: r.study });
}
