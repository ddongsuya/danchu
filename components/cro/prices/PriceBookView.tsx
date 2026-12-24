"use client";

/**
 * 기관 단가표 화면 (0047, 0061 시안 2026-12-06 "표 바로 입력"). 효력시험 표준가 계산에 쓰고,
 * 기관이 켜면 독성시험 동물 단가에도 쓴다 (0051 apply_tox).
 * 왼쪽 분류 목록, 오른쪽 단가표 한 장. 머리줄을 누르면 그 칸의 값, "분류 고치기"를 누르면 이름·순서가 표 안에서 열린다.
 * 단추가 넣어 둔 분류·칸·값은 숨기기만, 기관이 추가한 것은 지울 수 있다. 저장을 누르면 바뀐 줄을 먼저 보여 준다.
 * 엑셀은 지금 표와 같은 머리로 내려받아 채워 올린다. 올린 내용은 표에만 들어가고 저장은 따로 누른다.
 */
import { useMemo, useRef, useState } from "react";
import { CaretDown } from "@phosphor-icons/react";
import { AGAIN, PRICE_UNITS, PRICE_UNIT_LABEL, parsePrice, previewImport, unitLabel, type AnyCat, type AnyUnit, type ImportRow, type PriceItem } from "@/lib/price-book";
import { DEFAULT_SHEET, adjustPct, adjustPrice, applyConds, baseVals, catLabel, colVals, matrixOf, newKey, ownUnit, readSheetRows, strainInfo, withGroup, type Adjust, type NewCond, type PriceSheet, type SheetCat, type SheetRow } from "@/lib/price-sheet";
import type { PriceBook, PriceLog } from "@/lib/price-book-db";
import { workbook } from "@/lib/xlsx";
import { readXlsx } from "@/lib/xlsx-read";
import { useToast } from "@/components/ui/Toast";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { useLeaveGuard } from "@/components/cro/leave-guard";
import { BulkAdjust } from "./BulkAdjust";
import { MatrixView } from "./MatrixView";

const won = (n: number) => n.toLocaleString("ko-KR");
const digits = (s: string) => s.replace(/[^\d]/g, "");
const comma = (s: string) => (digits(s) ? won(Number(digits(s))) : "");

/** 표의 한 줄. key 는 화면에서만 쓰고, id 가 없으면 새 줄 */
type Row = { key: string; id: string | null; category: AnyCat; name: string; attrs: Record<string, string>; unit: AnyUnit; price: string; memo: string; sort: number };
const rowOf = (i: PriceItem): Row => {
  const attrs = i.category === "animal" ? withGroup(i.attrs) : i.attrs;
  return { key: i.id, id: i.id, category: i.category, name: i.name, attrs: attrs[AGAIN] ? { ...attrs, [AGAIN]: comma(attrs[AGAIN]) } : attrs, unit: i.unit, price: won(i.price), memo: i.memo, sort: i.sort };
};
const isBlank = (r: Row) => !r.id && !r.name.trim() && !r.price && !Object.values(r.attrs).some(Boolean);
/** 항목 이름을 비우면 조건을 이어 붙인 이름을 쓴다 */
const nameOf = (r: Row, cat?: SheetCat) => {
  if (r.name.trim()) return r.name.trim();
  const ks = (cat?.cols ?? []).filter((c) => c.k !== "group" && c.k !== AGAIN && !c.hide).map((c) => c.k);
  // 동물은 "NZW 토끼" 순서로 부른다
  if (r.category === "animal") ks.sort((a, b) => Number(b === "strain") - Number(a === "strain"));
  return ks.map((k) => r.attrs[k]).filter(Boolean).join(" ").slice(0, 120);
};
const same = (a: Row, b: Row) => JSON.stringify([a.name, Object.entries(a.attrs).filter(([, v]) => v).sort(), a.unit, a.price]) === JSON.stringify([b.name, Object.entries(b.attrs).filter(([, v]) => v).sort(), b.unit, b.price]);

type Pop = { kind: "cat" } | { kind: "addcat" } | { kind: "col"; k: string } | { kind: "addcol" } | null;
type Upload = { name: string; rows: ImportRow[]; src: SheetRow[]; conds: NewCond[]; on: Set<string>; skipped: string[] };

/** local: 검토 화면용. 서버에 보내지 않고 화면에서만 바꾼다 */
export function PriceBookView({ initial, readOnly = false, loadError = false, local = false }: { initial: PriceBook; readOnly?: boolean; loadError?: boolean; local?: boolean }) {
  const [base, setBase] = useState(() => ({ rows: initial.items.map(rowOf), sheet: initial.sheet ?? DEFAULT_SHEET }));
  const [rows, setRows] = useState<Row[]>(base.rows);
  const [sheet, setSheet] = useState<PriceSheet>(base.sheet);
  const [log, setLog] = useState<PriceLog[]>(initial.log);
  const [margin, setMargin] = useState<number>(initial.marginPct);
  const [applyTox, setApplyTox] = useState<boolean>(!!initial.applyTox);
  const [tab, setTab] = useState<string>("animal");
  const [pop, setPop] = useState<Pop>(null);
  /** 휴대폰: 분류 목록 → 단가표 한 장 */
  const [open, setOpen] = useState(false);
  const [bulk, setBulk] = useState(false);
  /** 줄 보기 · 행렬 보기 */
  const [grid, setGrid] = useState(false);
  const [openRow, setOpenRow] = useState<string | null>(null);
  const [err, setErr] = useState<{ text: string; key?: string } | null>(loadError ? { text: "단가표를 불러오지 못했어요. 새로고침해 주세요." } : null);
  const [up, setUp] = useState<Upload | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const toast = useToast();
  const confirm = useConfirm();

  const shown = sheet.cats.filter((c) => !c.hide);
  const cat = shown.find((c) => c.k === tab) ?? shown[0];
  const cols = cat.cols.filter((c) => !c.hide);
  const mine = rows.filter((r) => r.category === cat.k);
  const hasMemo = mine.some((r) => r.memo);
  const span = cols.length + (hasMemo ? 5 : 4);
  const off = readOnly || loadError;
  const shape = matrixOf(sheet, cat), matrix = grid && shape;

  const diff = useMemo(() => {
    const was = new Map(base.rows.map((r) => [r.key, r]));
    const now = new Set(rows.map((r) => r.key));
    return {
      fresh: rows.filter((r) => !was.has(r.key) && !isBlank(r)),
      changed: rows.flatMap((r) => { const b = was.get(r.key); return b && !same(b, r) ? [{ row: r, before: b }] : []; }),
      gone: base.rows.filter((r) => !now.has(r.key)),
      shape: JSON.stringify(sheet) !== JSON.stringify(base.sheet),
    };
  }, [rows, sheet, base]);
  const count = diff.fresh.length + diff.changed.length + diff.gone.length;
  const dirty = count > 0 || diff.shape;
  useLeaveGuard({ dirty, what: "단가표", manual: true });

  /* ── 줄 ── */
  const patch = (key: string, p: Partial<Row>) => { setErr(null); setRows((xs) => xs.map((r) => (r.key === key ? { ...r, ...p } : r))); };
  const setAttr = (r: Row, k: string, v: string) => {
    const attrs = { ...r.attrs, [k]: v };
    // 계통을 고르면 종과 구분이 따라온다
    const info = r.category === "animal" && k === "strain" ? strainInfo(v) : null;
    patch(r.key, { attrs: info ? { ...attrs, ...info } : attrs });
  };
  /** 새 줄. 행렬에서는 조건과 단가가 정해진 채로 들어온다 */
  const addRow = (attrs: Record<string, string> = {}, price = "") => {
    const key = `n${Date.now()}`;
    const last = mine.at(-1);
    setErr(null);
    setRows((xs) => [...xs, { key, id: null, category: cat.k, name: "", attrs, unit: last?.unit ?? (cat.k === "dosing" || cat.k === "observe" || cat.k === "imaging" ? "head_time" : cat.k === "housing" ? "head_day" : cat.k === "molecular" ? "sample_item" : cat.k === "report" ? "lot" : "head"), price, memo: "", sort: (last?.sort ?? 0) + 1 }]);
    if (!price) setOpenRow(key);
  };

  /* ── 일괄 조정 ── */
  const adjusted = (a: Adjust) => rows.flatMap((r) => {
    if (!shown.some((c) => c.k === r.category)) return [];
    const p = parsePrice(r.price), pct = adjustPct(a, r.category, r.attrs.supplier ?? "");
    if (p === null || !pct) return [];
    const again = parsePrice(r.attrs[AGAIN] ?? "");
    const next = { ...r, price: won(adjustPrice(p, pct, a.unit)), attrs: again === null ? r.attrs : { ...r.attrs, [AGAIN]: won(adjustPrice(again, pct, a.unit)) } };
    return same(r, next) ? [] : [next];
  });
  const applyBulk = (a: Adjust) => {
    const next = new Map(adjusted(a).map((r) => [r.key, r]));
    setErr(null);
    setRows((xs) => xs.map((r) => next.get(r.key) ?? r));
    setBulk(false);
    toast(`단가 ${next.size}개를 바꿨어요. 저장하면 반영돼요.`);
  };

  /* ── 모양 ── */
  const setCat = (k: string, f: (c: SheetCat) => SheetCat) => setSheet((s) => ({ ...s, cats: s.cats.map((c) => (c.k === k ? f(c) : c)) }));
  /** 보이는 것끼리 자리를 바꾼다 */
  const swap = <T extends { hide?: boolean; k: string }>(xs: T[], k: string, d: 1 | -1): T[] => {
    const vis = xs.filter((x) => !x.hide);
    const t = vis[vis.findIndex((x) => x.k === k) + d];
    if (!t) return xs;
    const me = xs.find((x) => x.k === k)!;
    return xs.map((x) => (x === me ? t : x === t ? me : x));
  };
  const addVal = (k: string, v: string) => {
    const id = `${cat.k}.${k}`;
    const t = v.replace(/\s+/g, " ").trim().slice(0, 60);
    if (!t) return "";
    setSheet((s) => {
      const cur = s.vals[id] ?? { hide: [], add: [] };
      if (baseVals(cat.k, k).includes(t)) return { ...s, vals: { ...s.vals, [id]: { ...cur, hide: cur.hide.filter((x) => x !== t) } } };
      return cur.add.includes(t) ? s : { ...s, vals: { ...s.vals, [id]: { ...cur, add: [...cur.add, t] } } };
    });
    return t;
  };
  const addUnit = (v: string): AnyUnit | null => {
    const known = PRICE_UNITS.find((u) => PRICE_UNIT_LABEL[u] === v.trim());
    const u = known ?? ownUnit(v);
    if (u && !known) setSheet((s) => (s.units.includes(u) ? s : { ...s, units: [...s.units, u] }));
    return u;
  };
  const dropCat = async (c: SheetCat) => {
    const n = rows.filter((r) => r.category === c.k).length;
    if (n && !(await confirm({ title: `${c.label} 분류를 지울까요?`, body: `이 분류의 단가 ${n}개도 함께 지워요.`, confirmLabel: "지우기", danger: true }))) return;
    setRows((xs) => xs.filter((r) => r.category !== c.k));
    setSheet((s) => ({ ...s, cats: s.cats.filter((x) => x.k !== c.k) }));
    setPop(null);
  };

  /* ── 저장 ── */
  async function save() {
    const list = [...diff.fresh, ...diff.changed.map((x) => x.row)];
    for (const r of list) {
      const c = sheet.cats.find((x) => x.k === r.category);
      const text = !nameOf(r, c) ? "항목 이름을 적어 주세요." : parsePrice(r.price) === null ? "단가를 적어 주세요." : null;
      if (text) { if (c && !c.hide) setTab(c.k); setGrid(false); setOpen(true); setOpenRow(r.key); setErr({ text: `${nameOf(r, c) || "새 줄"}: ${text}`, key: r.key }); return; }
    }
    setErr(null);
    const send = async () => {
      if (local) { setBase({ rows, sheet }); return; }
      const upserts = list.map((r) => ({ key: r.key, id: r.id, category: r.category, name: nameOf(r, sheet.cats.find((x) => x.k === r.category)), attrs: r.attrs, unit: r.unit, price: r.price, memo: r.memo, sort: r.sort }));
      const res = await fetch("/api/cro/price-book", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ sheet, upserts, archive: diff.gone.map((r) => r.id) }) }).catch(() => null);
      const j = res ? await res.json().catch(() => ({})) : {};
      if (!res?.ok) throw new Error(typeof j.error === "string" ? j.error : "단가표를 저장하지 못했어요. 다시 시도해 주세요.");
      const b = j as PriceBook;
      const next = b.items.map(rowOf);
      setBase({ rows: next, sheet: b.sheet ?? DEFAULT_SHEET });
      setRows(next);
      setSheet(b.sheet ?? DEFAULT_SHEET);
      setLog(b.log);
    };
    // 이름·순서만 바뀌었으면 확인할 금액이 없다
    if (!count) {
      try { await send(); toast("단가표를 저장했어요."); } catch (e) { setErr({ text: (e as Error).message }); }
      return;
    }
    const line = (st: string, r: Row, a: string, b: string) => <tr key={r.key}><td>{st}</td><td>{catLabel(sheet, r.category)}</td><td>{nameOf(r, sheet.cats.find((x) => x.k === r.category))}</td><td className="r pb__num">{a}</td><td className="r pb__num"><b>{b}</b></td></tr>;
    const ok = await confirm({
      title: `바뀐 줄 ${count}개`,
      confirmLabel: "저장",
      pendingLabel: "저장 중",
      action: send,
      body: (
        <div className="pb__diff" tabIndex={0} role="region" aria-label="바뀐 줄">
          <table>
            <thead><tr><th scope="col">상태</th><th scope="col">분류</th><th scope="col">항목</th><th scope="col" className="r">전 (원)</th><th scope="col" className="r">후 (원)</th></tr></thead>
            <tbody>
              {diff.fresh.map((r) => line("새 줄", r, "", r.price))}
              {diff.changed.map(({ row, before }) => line("바뀜", row, before.price, row.price))}
              {diff.gone.map((r) => line("지움", r, r.price, ""))}
            </tbody>
          </table>
        </div>
      ),
    });
    if (ok) toast("단가표를 저장했어요.");
  }

  /* ── 엑셀 ── */
  function download() {
    const book = workbook(shown.map((c) => {
      const cs = c.cols.filter((x) => !x.hide);
      return {
        name: c.label,
        rows: [
          [{ v: "항목", bold: true }, ...cs.map((x) => ({ v: x.label, bold: true })), { v: "단위", bold: true }, { v: "단가 (원)", bold: true }],
          ...rows.filter((r) => r.category === c.k && !isBlank(r)).map((r) => [nameOf(r, c), ...cs.map((x) => (x.k === AGAIN ? parsePrice(r.attrs[AGAIN] ?? "") : r.attrs[x.k] || null)), unitLabel(r.unit), parsePrice(r.price)]),
        ],
        widths: [26, ...cs.map(() => 18), 12, 14],
      };
    }));
    const url = URL.createObjectURL(new Blob([book as BlobPart], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "단가표.xlsx";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  /** 지금 표(저장 전 고친 것 포함)와 견준다 */
  const asItems = (xs: Row[]): PriceItem[] => xs.filter((r) => parsePrice(r.price) !== null).map((r) => ({ id: r.key, category: r.category, name: nameOf(r, sheet.cats.find((x) => x.k === r.category)), attrs: r.attrs, unit: r.unit, price: parsePrice(r.price)!, memo: r.memo, sort: r.sort, archived: false }));
  async function pick(f: File) {
    setErr(null);
    try {
      if (f.size > 5_000_000) throw new Error("5MB 이하 엑셀 파일을 골라 주세요.");
      const bytes = new Uint8Array(await f.arrayBuffer());
      const units = new Map<string, AnyUnit>([...PRICE_UNITS.map((u) => [PRICE_UNIT_LABEL[u], u] as [string, AnyUnit]), ...sheet.units.map((u) => [unitLabel(u), u] as [string, AnyUnit])]);
      const used = new Set(rows.flatMap((r) => Object.entries(r.attrs).map(([k, v]) => `${r.category}.${k}.${v}`)));
      const first = await readXlsx(bytes);
      const src: SheetRow[] = [];
      const conds = new Map<string, NewCond>();
      const skipped: string[] = [];
      for (let i = 0; i < first.sheets.length; i++) {
        const got = i ? await readXlsx(bytes, i) : first;
        const r = readSheetRows(sheet, first.sheets[i], got.sheet.rows, units, used);
        if (r.unknown) skipped.push(first.sheets[i]);
        src.push(...r.rows);
        for (const c of r.conds) conds.set(c.id, c);
      }
      if (!src.length) throw new Error("단가를 찾지 못했어요. 엑셀 양식을 내려받아 채운 파일을 골라 주세요.");
      const list = [...conds.values()];
      const all = applyConds(sheet, src, list);
      setUp({ name: f.name, src, conds: list, on: new Set(list.map((c) => c.id)), rows: previewImport(all.rows, asItems(rows), all.sheet), skipped });
      setPop(null);
    } catch (e) {
      setErr({ text: e instanceof Error ? e.message : "엑셀 파일을 읽지 못했어요." });
    }
  }
  function applyUpload() {
    if (!up) return;
    const got = applyConds(sheet, up.src, up.conds.filter((c) => up.on.has(c.id)));
    const res = previewImport(got.rows, asItems(rows), got.sheet);
    const money = (a: Record<string, string>) => (a[AGAIN] ? { ...a, [AGAIN]: comma(a[AGAIN]) } : a);
    setSheet(got.sheet);
    setRows((xs) => {
      const next = [...xs];
      res.forEach((r, i) => {
        if (r.status === "changed") { const at = next.findIndex((x) => x.key === r.id); if (at >= 0) next[at] = { ...next[at], price: won(r.value.price), attrs: { ...next[at].attrs, ...money(r.value.attrs) } }; }
        else if (r.status === "new") next.push({ key: `x${Date.now()}-${i}`, id: null, category: r.value.category, name: r.value.name, attrs: money(r.value.category === "animal" ? withGroup(r.value.attrs) : r.value.attrs), unit: r.value.unit, price: won(r.value.price), memo: "", sort: next.length + i });
      });
      return next;
    });
    const n = res.filter((r) => r.status === "new" || r.status === "changed").length;
    setUp(null);
    toast(`단가표에 ${n}줄을 넣었어요. 저장하면 반영돼요.`);
  }

  if (up) return <UploadResult up={up} setUp={setUp} sheet={sheet} onApply={applyUpload} />;

  const colPop = pop?.kind === "col" ? cols.find((c) => c.k === pop.k) : undefined;
  const toggle = (p: NonNullable<Pop>) => setPop((x) => (x && x.kind === p.kind && (x.kind !== "col" || (p.kind === "col" && x.k === p.k)) ? null : p));
  const headBtn = (c: { k: string; label: string }) => (
    <button type="button" className="pb__hb" aria-expanded={pop?.kind === "col" && pop.k === c.k} onClick={() => toggle({ kind: "col", k: c.k })} disabled={off}>
      {c.label}<CaretDown size={12} aria-hidden="true" />
    </button>
  );
  const addCol = <button type="button" className="pb__hb pb__hb--add" aria-expanded={pop?.kind === "addcol"} onClick={() => toggle({ kind: "addcol" })} disabled={off}>+ 칸</button>;
  const hiddenCats = sheet.cats.filter((c) => c.hide);
  const vis = shown.findIndex((c) => c.k === cat.k);

  return (
    <div className="pb" data-open={open ? "1" : undefined}>
      <header className="pb__head pb__head--act">
        <h2 className="ss__h">효력</h2>
        <button type="button" className="b2 bsm" aria-expanded={bulk} onClick={() => setBulk((x) => !x)} disabled={off || !rows.length}>일괄 조정</button>
      </header>
      {bulk && <BulkAdjust cats={shown.filter((c) => rows.some((r) => r.category === c.k))} suppliers={[...new Set(rows.filter((r) => r.category === "animal").map((r) => r.attrs.supplier ?? ""))].sort((a, b) => Number(!a) - Number(!b))} countOf={(a) => adjusted(a).length} onApply={applyBulk} onClose={() => setBulk(false)} />}
      {err && <p className="fld__err pb__err" role="alert">{err.text}</p>}
      <div className="pb__two">
        <nav className="pb__list" aria-label="분류">
          {shown.map((c) => (
            <button key={c.k} type="button" className="pb__li" aria-current={c.k === cat.k ? "true" : undefined} onClick={() => { setTab(c.k); setPop(null); setOpenRow(null); setOpen(true); }}>
              <span>{c.label}</span><span className="pb__mut">단가 {rows.filter((r) => r.category === c.k).length}개</span>
            </button>
          ))}
          <button type="button" className="pb__li pb__li--add" aria-expanded={pop?.kind === "addcat"} onClick={() => { toggle({ kind: "addcat" }); setOpen(true); }} disabled={off}>
            <span>+ 분류</span>{hiddenCats.length > 0 && <span className="pb__mut">숨김 {hiddenCats.length}개</span>}
          </button>
        </nav>

        <section className="pb__sheet" aria-labelledby="pb-cat">
          <button type="button" className="btxt pb__back" onClick={() => { setOpen(false); setPop(null); }}>분류 목록</button>
          {pop?.kind === "addcat" && (
            <PopBox title="새 분류" onClose={() => setPop(null)}>
              <AddLine label="새 분류 이름" placeholder="예: 임상병리" button="분류 추가" onAdd={(v) => { const had = sheet.cats.find((c) => c.label === v); if (had) { setCat(had.k, ({ hide: _h, ...x }) => x); setTab(had.k); setPop(null); return; } const k = newKey("c_") as AnyCat; setSheet((s) => ({ ...s, cats: [...s.cats, { k, label: v.slice(0, 30), own: true, cols: [] }] })); setTab(k); setPop(null); }} />
              {hiddenCats.length > 0 && (
                <ul className="pb__vl">
                  {hiddenCats.map((c) => <li key={c.k} data-off="1"><span>{c.label}</span><button type="button" className="btxt" onClick={() => { setCat(c.k, ({ hide: _h, ...x }) => x); setTab(c.k); setPop(null); }}>다시 보이기</button></li>)}
                </ul>
              )}
            </PopBox>
          )}
          <div className="pb__bar">
            <h2 id="pb-cat">{cat.label} 단가 <span className="pb__cnt">{mine.length}개</span></h2>
            <button type="button" className="btxt pb__edit" aria-expanded={pop?.kind === "cat"} onClick={() => toggle({ kind: "cat" })} disabled={off}>분류 고치기</button>
            {shape && (
              <div className="seg pb__view" role="group" aria-label="보기">
                <button type="button" aria-pressed={!grid} onClick={() => setGrid(false)}>줄</button>
                <button type="button" aria-pressed={grid} onClick={() => { setGrid(true); if (pop?.kind !== "cat") setPop(null); }}>행렬</button>
              </div>
            )}
            <span className="pb__xls">
              <button type="button" className="b2 bsm" onClick={download}>엑셀 양식 내려받기</button>
              <button type="button" className="b2 bsm" onClick={() => file.current?.click()} disabled={off}>엑셀 올리기</button>
              <input ref={file} type="file" accept=".xlsx" hidden aria-label="단가표 엑셀" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void pick(f); }} />
            </span>
          </div>
          {pop?.kind === "cat" && (
            <PopBox title={`${cat.label} 분류`} onClose={() => setPop(null)}>
              <div className="pb__poprow">
                <input className="inp" aria-label="분류 이름" maxLength={30} value={cat.label} onChange={(e) => setCat(cat.k, (c) => ({ ...c, label: e.target.value }))} onBlur={() => { if (!cat.label.trim()) setCat(cat.k, (c) => ({ ...c, label: DEFAULT_SHEET.cats.find((x) => x.k === c.k)?.label ?? "새 분류" })); }} />
                <button type="button" className="btxt" disabled={vis <= 0} onClick={() => setSheet((s) => ({ ...s, cats: swap(s.cats, cat.k, -1) }))}>위로</button>
                <button type="button" className="btxt" disabled={vis >= shown.length - 1} onClick={() => setSheet((s) => ({ ...s, cats: swap(s.cats, cat.k, 1) }))}>아래로</button>
                {cat.own
                  ? <button type="button" className="btxt" disabled={shown.length < 2} onClick={() => void dropCat(cat)}>분류 지우기</button>
                  : <button type="button" className="btxt" disabled={shown.length < 2} onClick={() => { setCat(cat.k, (c) => ({ ...c, hide: true })); setPop(null); }}>분류 숨기기</button>}
              </div>
            </PopBox>
          )}

          {matrix && <MatrixView key={cat.k} cat={cat} sheet={sheet} m={matrix} rows={mine} off={off} comma={comma}
            onShape={(m) => setSheet((s) => ({ ...s, mx: { ...s.mx, [cat.k]: m } }))} onAddVal={addVal} onAdd={addRow}
            onPrice={(key, price) => patch(key, { price })} onAgain={(key, v) => { const r = rows.find((x) => x.key === key); if (r) setAttr(r, AGAIN, v); }}
            onDrop={(key) => setRows((xs) => xs.filter((r) => r.key !== key))} onOpenRows={() => setGrid(false)} />}
          {!matrix && <><div className="pb__cols" aria-label="칸">{cols.map((c) => <span key={c.k}>{headBtn(c)}</span>)}{addCol}</div>
          <div className="pb__tablewrap">
            <table className="pb__table">
              <thead>
                <tr>
                  <th scope="col">항목</th>
                  {cols.map((c) => <th key={c.k} scope="col">{headBtn(c)}</th>)}
                  <th scope="col">{addCol}</th>
                  <th scope="col">단위</th>
                  <th scope="col" className="r">단가 (원)</th>
                  {hasMemo && <th scope="col">메모</th>}
                </tr>
              </thead>
              <tbody>
                {(colPop || pop?.kind === "addcol") && (
                  <tr className="pb__pr"><td colSpan={span}>
                    {colPop ? <ColPop cat={cat} col={colPop} cols={cols} sheet={sheet} setSheet={setSheet} setCat={setCat} swap={swap} addVal={addVal} rows={mine} setRows={setRows} onClose={() => setPop(null)} /> : (
                      <PopBox title="새 칸" onClose={() => setPop(null)}>
                        <AddLine label="새 칸 이름" placeholder="예: 투여 부피" button="칸 추가" onAdd={(v) => { const had = cat.cols.find((c) => c.label === v); if (had) { setCat(cat.k, (c) => ({ ...c, cols: c.cols.map((x) => (x.k === had.k ? { ...x, hide: undefined } : x)) })); setPop({ kind: "col", k: had.k }); return; } const k = newKey("f_"); setCat(cat.k, (c) => ({ ...c, cols: [...c.cols, { k, label: v.slice(0, 30), own: true }] })); setPop({ kind: "col", k }); }} />
                        {cat.cols.some((c) => c.hide) && (
                          <ul className="pb__vl">
                            {cat.cols.filter((c) => c.hide).map((c) => <li key={c.k} data-off="1"><span>{c.label}</span><button type="button" className="btxt" onClick={() => setCat(cat.k, (x) => ({ ...x, cols: x.cols.map((y) => (y.k === c.k ? { k: y.k, label: y.label } : y)) }))}>다시 보이기</button></li>)}
                          </ul>
                        )}
                      </PopBox>
                    )}
                  </td></tr>
                )}
                {mine.map((r) => {
                  const label = nameOf(r, cat) || "새 줄";
                  return (
                    <tr key={r.key} data-open={openRow === r.key ? "1" : undefined} data-err={err?.key === r.key ? "1" : undefined}>
                      <td className="pb__nm"><input className="inp" aria-label={`${label} 항목`} value={r.name} placeholder={nameOf(r, cat) || "항목"} maxLength={120} onChange={(e) => patch(r.key, { name: e.target.value })} disabled={off} autoFocus={!r.id && r.key.startsWith("n") && !r.name && !r.price} /></td>
                      {cols.map((c) => (
                        <td key={c.k} className="pb__cv" data-l={c.label}>
                          {c.k === AGAIN
                            ? <input className="inp pb__num r" inputMode="numeric" aria-label={`${label} ${c.label}`} value={r.attrs[AGAIN] ?? ""} placeholder={r.price} onChange={(e) => setAttr(r, AGAIN, comma(e.target.value.slice(0, 14)))} disabled={off} />
                            : <Cell label={`${label} ${c.label}`} value={r.attrs[c.k] ?? ""} options={colVals(sheet, cat.k, c.k)} list={c.k === "supplier" || baseVals(cat.k, c.k).length > 0 || !!sheet.vals[`${cat.k}.${c.k}`]?.add.length} blank={c.k === "supplier" ? "업체 미지정" : ""} addLabel="+ 값 추가" onPick={(v) => setAttr(r, c.k, v)} onAdd={(v) => { const t = addVal(c.k, v); if (t) setAttr(r, c.k, t); }} disabled={off} />}
                        </td>
                      ))}
                      <td className="pb__gap" />
                      <td className="pb__cv" data-l="단위">
                        <Cell label={`${label} 단위`} value={r.unit} options={[...PRICE_UNITS, ...sheet.units]} text={(v) => unitLabel(v as AnyUnit)} list addLabel="+ 단위 추가" onPick={(v) => v && patch(r.key, { unit: v as AnyUnit })} onAdd={(v) => { const u = addUnit(v); if (u) patch(r.key, { unit: u }); }} disabled={off} noBlank />
                      </td>
                      <td className="r pb__pc">
                        <span><input className="inp pb__num r" inputMode="numeric" aria-label={`${label} 단가`} value={r.price} onChange={(e) => patch(r.key, { price: comma(e.target.value.slice(0, 16)) })} disabled={off} />
                        <button type="button" className="btxt" aria-label={`${label} 지우기`} onClick={() => setRows((xs) => xs.filter((x) => x.key !== r.key))} disabled={off}>지우기</button></span>
                      </td>
                      {hasMemo && <td className="pb__cv" data-l="메모"><input className="inp" aria-label={`${label} 메모`} value={r.memo} maxLength={200} onChange={(e) => patch(r.key, { memo: e.target.value })} disabled={off} /></td>}
                      <td className="pb__mob"><button type="button" className="btxt" aria-expanded={openRow === r.key} onClick={() => setOpenRow((k) => (k === r.key ? null : r.key))}>조건 {cols.filter((c) => r.attrs[c.k]).length}개, {unitLabel(r.unit)}</button></td>
                    </tr>
                  );
                })}
                {!mine.length && <tr className="pb__none"><td colSpan={span}>단가 0개</td></tr>}
              </tbody>
            </table>
          </div></>}
          <div className="pb__foot">
            {matrix ? <span /> : <button type="button" className="b2 bsm" onClick={() => addRow()} disabled={off}>+ 줄 추가</button>}
            <button type="button" className="b1 pb__save" onClick={() => void save()} disabled={off || !dirty}>저장{count ? ` (바뀐 줄 ${count}개)` : ""}</button>
          </div>
        </section>
      </div>

      <div className="pb__side">
        <MarginCard value={margin} onSaved={setMargin} readOnly={readOnly} local={local} />
        <ToxCard on={applyTox} onSaved={setApplyTox} readOnly={readOnly} local={local} />
        <section className="pb__log" aria-labelledby="pb-log">
          <h2 id="pb-log">단가 바꾼 기록</h2>
          {log.length ? (
            <ul>
              {log.map((l) => (
                <li key={l.id}>
                  <time dateTime={l.changed_at}>{l.changed_at.slice(0, 10)}</time>
                  <span>
                    {l.item_name}{" "}
                    <span className="pb__num">
                      {l.before === null ? `추가 ${won(l.after ?? 0)}` : l.after === null ? "지움" : `${won(l.before)} → ${won(l.after)}`}
                    </span>
                    {l.via === "agent" && <span className="pb__tag">에이전트</span>}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="pb__mut">기록 없음</p>
          )}
        </section>
      </div>
    </div>
  );
}

function PopBox({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="pb__pop" role="group" aria-label={title} onKeyDown={(e) => { if (e.key === "Escape") onClose(); }}>
      <div className="pb__poph"><b>{title}</b><button type="button" className="btxt" onClick={onClose}>닫기</button></div>
      {children}
    </div>
  );
}

function AddLine({ label, placeholder, button, onAdd }: { label: string; placeholder?: string; button: string; onAdd: (v: string) => void }) {
  const [v, setV] = useState("");
  const add = () => { if (v.trim()) { onAdd(v.trim()); setV(""); } };
  return (
    <div className="pb__poprow">
      <input className="inp" aria-label={label} placeholder={placeholder} value={v} maxLength={60} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); add(); } }} />
      <button type="button" className="b2 bsm" onClick={add} disabled={!v.trim()}>{button}</button>
    </div>
  );
}

/** 표의 고르는 칸. 목록이 없는 칸은 바로 적는다. 맨 끝 "추가"를 고르면 그 자리에서 새 값을 적는다 */
function Cell({ label, value, options, list, text = (v) => v, blank = "", noBlank, addLabel, onPick, onAdd, disabled }: { label: string; value: string; options: string[]; list: boolean; text?: (v: string) => string; blank?: string; noBlank?: boolean; addLabel: string; onPick: (v: string) => void; onAdd: (v: string) => void; disabled?: boolean }) {
  const [adding, setAdding] = useState(false);
  if (!list) return <input className="inp" aria-label={label} value={value} maxLength={60} onChange={(e) => onPick(e.target.value)} disabled={disabled} />;
  if (adding) {
    const done = (v: string) => { setAdding(false); if (v.trim()) onAdd(v.trim()); };
    return <input className="inp" aria-label={`${label} 새 값`} autoFocus maxLength={60} onBlur={(e) => done(e.target.value)} onKeyDown={(e) => { if (e.nativeEvent.isComposing) return; if (e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); } else if (e.key === "Escape") { e.currentTarget.value = ""; e.currentTarget.blur(); } }} />;
  }
  return (
    <select className="sel" aria-label={label} value={value} onChange={(e) => (e.target.value === "__add" ? setAdding(true) : onPick(e.target.value))} disabled={disabled}>
      {!noBlank && <option value="">{blank}</option>}
      {value && !options.includes(value) && <option value={value}>{text(value)}</option>}
      {options.map((o) => <option key={o} value={o}>{text(o)}</option>)}
      <option value="__add">{addLabel}</option>
    </select>
  );
}

/** 머리줄을 눌러 여는 값 목록 */
function ColPop({ cat, col, cols, sheet, setSheet, setCat, swap, addVal, rows, setRows, onClose }: {
  cat: SheetCat; col: SheetCat["cols"][number]; cols: SheetCat["cols"]; sheet: PriceSheet; setSheet: React.Dispatch<React.SetStateAction<PriceSheet>>;
  setCat: (k: string, f: (c: SheetCat) => SheetCat) => void; swap: (xs: SheetCat["cols"], k: string, d: 1 | -1) => SheetCat["cols"]; addVal: (k: string, v: string) => string;
  rows: Row[]; setRows: React.Dispatch<React.SetStateAction<Row[]>>; onClose: () => void;
}) {
  const id = `${cat.k}.${col.k}`;
  const st = sheet.vals[id] ?? { hide: [], add: [] };
  const money = col.k === AGAIN;
  const at = cols.findIndex((c) => c.k === col.k);
  const put = (f: (s: { hide: string[]; add: string[] }) => { hide: string[]; add: string[] }) => setSheet((s) => ({ ...s, vals: { ...s.vals, [id]: f(s.vals[id] ?? { hide: [], add: [] }) } }));
  const rename = (from: string, to: string) => {
    const t = to.replace(/\s+/g, " ").trim().slice(0, 60);
    if (!t || t === from || st.add.includes(t) || baseVals(cat.k, col.k).includes(t)) return;
    put((s) => ({ ...s, add: s.add.map((x) => (x === from ? t : x)) }));
    setRows((xs) => xs.map((r) => (r.category === cat.k && r.attrs[col.k] === from ? { ...r, attrs: { ...r.attrs, [col.k]: t } } : r)));
  };
  const used = (v: string) => rows.filter((r) => r.attrs[col.k] === v).length;
  const vals = [...baseVals(cat.k, col.k), ...st.add];
  return (
    <PopBox title={money ? col.label : `${col.label} 값 ${vals.length - st.hide.length}개`} onClose={onClose}>
      <div className="pb__poprow">
        <button type="button" className="btxt" disabled={at <= 0} onClick={() => setCat(cat.k, (c) => ({ ...c, cols: swap(c.cols, col.k, -1) }))}>앞으로</button>
        <button type="button" className="btxt" disabled={at >= cols.length - 1} onClick={() => setCat(cat.k, (c) => ({ ...c, cols: swap(c.cols, col.k, 1) }))}>뒤로</button>
        {col.own
          ? <button type="button" className="btxt" onClick={() => { setCat(cat.k, (c) => ({ ...c, cols: c.cols.filter((x) => x.k !== col.k) })); setRows((xs) => xs.map((r) => { if (r.category !== cat.k || !(col.k in r.attrs)) return r; const { [col.k]: _gone, ...attrs } = r.attrs; return { ...r, attrs }; })); onClose(); }}>칸 지우기</button>
          : <button type="button" className="btxt" onClick={() => { setCat(cat.k, (c) => ({ ...c, cols: c.cols.map((x) => (x.k === col.k ? { ...x, hide: true } : x)) })); onClose(); }}>칸 숨기기</button>}
      </div>
      {!money && (
        <>
          {vals.length > 0 && (
            <ul className="pb__vl">
              {vals.map((v) => {
                const own = st.add.includes(v), hid = st.hide.includes(v), info = cat.k === "animal" && col.k === "strain" ? strainInfo(v) : null;
                return (
                  <li key={v} data-off={hid ? "1" : undefined}>
                    {own ? <input className="inp" aria-label={`${v} 이름`} defaultValue={v} maxLength={60} onBlur={(e) => rename(v, e.target.value)} /> : <span>{v}{info && <span className="pb__mut"> {info.species}, {info.group}</span>}</span>}
                    {own
                      ? <button type="button" className="btxt" disabled={used(v) > 0} title={used(v) ? `단가 ${used(v)}개에서 쓰는 중` : undefined} onClick={() => put((s) => ({ ...s, add: s.add.filter((x) => x !== v) }))}>{used(v) ? `${used(v)}개에서 씀` : "지우기"}</button>
                      : <button type="button" className="btxt" onClick={() => put((s) => ({ ...s, hide: hid ? s.hide.filter((x) => x !== v) : [...s.hide, v] }))}>{hid ? "다시 보이기" : "숨기기"}</button>}
                  </li>
                );
              })}
            </ul>
          )}
          <AddLine label={`${col.label} 새 값`} placeholder={col.k === "supplier" ? "업체 이름" : "새 값"} button={col.k === "supplier" ? "업체 추가" : "값 추가"} onAdd={(v) => addVal(col.k, v)} />
        </>
      )}
    </PopBox>
  );
}

const UP_LABEL = { new: "새 줄", changed: "바뀜", same: "같음", error: "오류" } as const;
function UploadResult({ up, setUp, sheet, onApply }: { up: Upload; setUp: (u: Upload | null) => void; sheet: PriceSheet; onApply: () => void }) {
  const n = (s: ImportRow["status"]) => up.rows.filter((r) => r.status === s).length;
  const todo = n("new") + n("changed");
  const order = { error: 0, changed: 1, new: 2, same: 3 };
  const list = up.rows.map((r, i) => ({ r, src: up.src[i] })).sort((a, b) => order[a.r.status] - order[b.r.status]);
  return (
    <div className="pb pb--up">
      <header className="pb__head"><h1>엑셀 올린 결과</h1></header>
      <p className="pb__mut">{up.name}. 새 줄 {n("new")}개, 바뀜 {n("changed")}개, 같음 {n("same")}개, 새 조건 {up.conds.length}개, 오류 {n("error")}개{up.skipped.length ? `. 단가표에 없는 시트 ${up.skipped.join(", ")}` : ""}</p>
      {up.conds.length > 0 && (
        <section className="pb__conds" aria-labelledby="pb-nc">
          <h2 id="pb-nc">새 조건 {up.conds.length}개</h2>
          {up.conds.map((c) => (
            <label key={c.id}>
              <input type="checkbox" checked={up.on.has(c.id)} onChange={(e) => { const on = new Set(up.on); if (e.target.checked) on.add(c.id); else on.delete(c.id); setUp({ ...up, on }); }} />
              <span>{c.label} <span className="pb__mut">{c.kind === "unit" ? "단위" : `${catLabel(sheet, c.cat)} ${c.kind === "col" ? "새 칸" : sheet.cats.find((x) => x.k === c.cat)?.cols.find((x) => x.k === c.col)?.label ?? ""}`}</span></span>
            </label>
          ))}
        </section>
      )}
      <div className="pb__tablewrap">
        <table className="pb__table pb__table--read">
          <thead><tr><th scope="col">상태</th><th scope="col">분류</th><th scope="col">항목</th><th scope="col" className="r">지금 (원)</th><th scope="col" className="r">올린 값 (원)</th></tr></thead>
          <tbody>
            {list.map(({ r, src }) => (
              <tr key={r.row} data-err={r.status === "error" ? "1" : undefined}>
                <td>{UP_LABEL[r.status]}</td>
                <td>{catLabel(sheet, src.category)}</td>
                <td>{src.name}{r.status === "error" && <span className="pb__mut"> {r.error}</span>}</td>
                <td className="r pb__num">{r.status === "changed" ? won(r.before) : r.status === "same" ? won(r.value.price) : ""}</td>
                <td className="r pb__num">{r.status === "error" ? String(src.price ?? "") : won(r.value.price)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="pb__foot">
        <button type="button" className="b2" onClick={() => setUp(null)}>취소</button>
        <button type="button" className="b1 pb__save" onClick={onApply} disabled={!todo && !up.on.size}>단가표에 {todo}줄 넣기</button>
      </div>
    </div>
  );
}

function MarginCard({ value, onSaved, readOnly, local }: { value: number; onSaved: (n: number) => void; readOnly: boolean; local: boolean }) {
  const [draft, setDraft] = useState(String(value));
  const [state, setState] = useState<"idle" | "saving" | "error">("idle");
  const [msg, setMsg] = useState<string | null>(null);
  const dirty = draft.trim() !== String(value);

  async function save() {
    if (!dirty) return;
    setState("saving");
    setMsg(null);
    try {
      if (local) {
        const n = Math.round(Number(draft) * 100) / 100;
        if (!Number.isFinite(n) || n < 0 || n > 300) throw new Error("관리비·이익은 0~300 사이 숫자로 적어 주세요.");
        onSaved(n);
        setDraft(String(n));
        setState("idle");
        return;
      }
      const res = await fetch("/api/cro/price-book", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ margin_pct: draft }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(typeof j.error === "string" ? j.error : "저장하지 못했어요.");
      onSaved(j.margin_pct);
      setDraft(String(j.margin_pct));
      setState("idle");
    } catch (e) {
      setState("error");
      setMsg((e as Error).message);
    }
  }

  return (
    <section className="pb__margin" aria-labelledby="pb-margin">
      <h2 id="pb-margin">관리비·이익</h2>
      <form
        className="pb__mrow"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <input
          className="pb__mval pb__num"
          inputMode="decimal"
          aria-label="관리비·이익 %"
          style={{ width: `${Math.max(1, draft.length) * 0.62 + 0.2}em` }}
          value={draft}
          onChange={(e) => setDraft(e.target.value.replace(/[^\d.]/g, "").slice(0, 6))}
          onBlur={() => void save()}
          disabled={readOnly || state === "saving"}
        />
        <span>%</span>
        {dirty && <button type="submit" className="b1 bsm" disabled={readOnly || state === "saving"}>저장</button>}
      </form>
      {msg ? <p className="fld__err" role="alert">{msg}</p> : <p className="pb__mut">단가 합계에 더함<br />의뢰자 비공개</p>}
    </section>
  );
}

/** 단가표를 독성시험 동물 단가에도 쓰기 (0051). 기관마다 다르게 정한다 */
function ToxCard({ on, onSaved, readOnly, local }: { on: boolean; onSaved: (v: boolean) => void; readOnly: boolean; local: boolean }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function flip() {
    const next = !on;
    setBusy(true);
    setMsg(null);
    try {
      if (!local) {
        const res = await fetch("/api/cro/price-book", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ apply_tox: next }) });
        const j = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(typeof j.error === "string" ? j.error : "저장하지 못했어요.");
      }
      onSaved(next);
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="pb__margin pb__tox" aria-labelledby="pb-tox">
      <div className="pb__toxrow">
        <h2 id="pb-tox">독성시험 동물 단가에도 쓰기</h2>
        <button type="button" className="tgl" aria-pressed={on} aria-labelledby="pb-tox" onClick={() => void flip()} disabled={readOnly || busy}><span /></button>
      </div>
      {msg ? <p className="fld__err" role="alert">{msg}</p> : <p className="pb__mut">시험 표준의 독성 동물·회복군 단가가 빈 칸이면 동물 분류 단가로 계산해요.</p>}
    </section>
  );
}
