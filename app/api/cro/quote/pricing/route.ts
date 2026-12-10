import { NextResponse } from "next/server";
import { sessionOrNull } from "@/lib/auth";
import { loadPriceTable, loadRule, savePriceTable, saveRule } from "@/lib/quote-pricing-db";
import { cleanPriceRows, cleanRule } from "@/lib/quote-pricing";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET — 내 기관의 단가표와 계산 규칙 */
export async function GET() {
  const s = await sessionOrNull("cro");
  if (!s || !s.profile.cro_org_id) return NextResponse.json({ error: "권한이 없습니다." }, { status: 403 });
  const org = s.profile.cro_org_id;
  const [table, rule] = await Promise.all([loadPriceTable(org), loadRule(org)]);
  return NextResponse.json({ table, rule });
}

/** POST { table?, rule? } — 보낸 쪽만 저장. table 은 통째로 보낸다 (빠진 줄은 지워진다) */
export async function POST(req: Request) {
  const s = await sessionOrNull("cro");
  if (!s || !s.profile.cro_org_id) return NextResponse.json({ error: "권한이 없습니다." }, { status: 403 });
  const org = s.profile.cro_org_id;
  const b = (await req.json().catch(() => ({}))) as { table?: unknown; rule?: unknown };
  if (b.table === undefined && b.rule === undefined) return NextResponse.json({ error: "저장할 내용이 없습니다." }, { status: 400 });

  const table = b.table !== undefined ? cleanPriceRows(b.table) : null;
  const rule = b.rule !== undefined ? cleanRule(b.rule) : null;
  const errors = [...(table?.errors ?? []), ...(rule?.errors ?? [])];
  if (errors.length) return NextResponse.json({ error: errors[0], errors }, { status: 400 });

  const out: { ok: true; table?: unknown; rule?: unknown } = { ok: true };
  if (table) {
    const r = await savePriceTable(org, table.rows);
    if (r.error) return NextResponse.json({ error: r.error }, { status: 500 });
    out.table = r.table;
  }
  if (rule) {
    const r = await saveRule(org, rule.rule);
    if (r.error) return NextResponse.json({ error: r.error }, { status: 500 });
    out.rule = r.rule;
  }
  return NextResponse.json(out);
}
