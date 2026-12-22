"use client";

/**
 * 단가표 행렬 입력 (2026-12-06 시안 2번). 줄 보기와 같은 단가를 탭 · 행 · 열로 놓고 칸에 바로 적는다.
 * 탭·행·열에 둘 칸은 기관이 "표 모양"에서 정한다. 비운 칸은 단가가 없는 것이다.
 */
import { useState } from "react";
import { AGAIN } from "@/lib/price-book";
import { matrixCols, matrixVals, strainInfo, type Matrix, type PriceSheet, type SheetCat } from "@/lib/price-sheet";

type MRow = { key: string; name: string; attrs: Record<string, string>; price: string };
type Props<R extends MRow> = {
  cat: SheetCat; sheet: PriceSheet; m: Matrix; rows: R[]; off: boolean; comma: (s: string) => string;
  onShape: (m: Matrix) => void; onAddVal: (col: string, v: string) => void;
  /** 단가가 없던 칸에 적으면 새 줄 */
  onAdd: (attrs: Record<string, string>, price: string) => void;
  onPrice: (key: string, price: string) => void; onAgain: (key: string, v: string) => void; onDrop: (key: string) => void;
  onOpenRows: () => void;
};

export function MatrixView<R extends MRow>({ cat, sheet, m, rows, off, comma, onShape, onAddVal, onAdd, onPrice, onAgain, onDrop, onOpenRows }: Props<R>) {
  const [tab, setTab] = useState<string | null>(null);
  const [shape, setShape] = useState(false);
  const [adding, setAdding] = useState("");
  const [draft, setDraft] = useState("");
  // 단가가 있던 행을 위에 놓는다. 적는 동안 자리가 바뀌지 않게 처음 한 번만 정한다
  const [first] = useState(() => new Set(rows.map((r) => r.attrs[m.r1] ?? "")));
  const label = (k: string) => cat.cols.find((c) => c.k === k)?.label ?? "";
  const text = (k: string, v: string) => v || (k === "supplier" ? "업체 미지정" : `${label(k)} 미지정`);
  const tabs = matrixVals(sheet, cat.k, m.tab, rows), at = tab != null && tabs.includes(tab) ? tab : tabs[0];
  const here = rows.filter((r) => !m.tab || (r.attrs[m.tab] ?? "") === at);
  const cols = matrixVals(sheet, cat.k, m.c, here), r2 = matrixVals(sheet, cat.k, m.r2, here);
  // 탭이 구분·종이면 그에 맞는 계통만 놓는다
  const fits = (v: string) => { const i = cat.k === "animal" && m.r1 === "strain" ? strainInfo(v) : null; return !i || (m.tab !== "group" && m.tab !== "species") || i[m.tab] === at || here.some((r) => r.attrs.strain === v); };
  const r1 = matrixVals(sheet, cat.k, m.r1, here).filter(fits).sort((a, b) => Number(first.has(b)) - Number(first.has(a)));
  const again = cat.cols.some((c) => c.k === AGAIN && !c.hide);
  const id = (a: string, b: string, c: string) => JSON.stringify([a, b, c]);
  const cells = new Map<string, R[]>();
  for (const r of here) { const k = id(r.attrs[m.r1] ?? "", m.r2 ? r.attrs[m.r2] ?? "" : "", r.attrs[m.c] ?? ""); cells.set(k, [...(cells.get(k) ?? []), r]); }
  const all = r1.length * r2.length * cols.length, filled = cells.size;
  const attrsOf = (a: string, b: string, c: string) => {
    const x = Object.fromEntries([[m.tab, at], [m.r1, a], [m.r2, b], [m.c, c]].filter(([k, v]) => k && v));
    const info = cat.k === "animal" && x.strain ? strainInfo(x.strain) : null;
    return info ? { ...x, ...info } : x;
  };
  const dims = matrixCols(sheet, cat);
  /** 이미 다른 자리에 있는 칸을 고르면 두 자리를 바꾼다 */
  const put = (k: keyof Matrix, v: string) => { const other = v ? (Object.keys(m) as (keyof Matrix)[]).find((x) => x !== k && m[x] === v) : undefined; onShape({ ...m, ...(other ? { [other]: m[k] } : {}), [k]: v }); setTab(null); };
  const pick = (k: keyof Matrix, name: string, none: boolean) => (
    <label className="fld"><span className="fld__lab">{name}</span>
      <select className="sel" value={m[k]} disabled={off} onChange={(e) => put(k, e.target.value)}>
        {none && <option value="">없음</option>}
        {/* 행·열은 비울 수 없으니, 비어 있는 자리와 바꾸는 고르기는 막는다 */}
        {dims.map((d) => <option key={d.k} value={d.k} disabled={none && !m[k] && (m.r1 === d.k || m.c === d.k)}>{d.label}</option>)}
      </select>
    </label>
  );
  const addTo = adding && label(adding) ? adding : "";
  const add = () => { const v = draft.trim(); if (!v || !addTo) return; onAddVal(addTo, v); if (addTo === m.tab) setTab(v); setDraft(""); setAdding(""); };

  return (
    <div className="mx">
      {m.tab && (
        <div className="chips mx__tabs" role="group" aria-label={label(m.tab)}>
          {tabs.map((t) => <button key={t} type="button" className="chip" aria-pressed={t === at} onClick={() => setTab(t)}>{text(m.tab, t)} <span className="tnum">{rows.filter((r) => (r.attrs[m.tab] ?? "") === t).length}개</span></button>)}
        </div>
      )}
      <div className="mx__add">
        {[...new Set([m.tab, m.r1, m.c])].filter(Boolean).map((k) => <button key={k} type="button" className="btxt" disabled={off} aria-expanded={addTo === k} onClick={() => { setAdding(addTo === k ? "" : k); setDraft(""); }}>+ {label(k)}</button>)}
        {addTo && (
          <span className="pb__poprow">
            <input className="inp" autoFocus maxLength={60} aria-label={`${label(addTo)} 새 값`} placeholder={`${label(addTo)} 이름`} value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); add(); } else if (e.key === "Escape") setAdding(""); }} />
            <button type="button" className="b2 bsm" disabled={!draft.trim()} onClick={add}>추가</button>
          </span>
        )}
        <button type="button" className="btxt mx__n" aria-expanded={shape} disabled={off} onClick={() => setShape((x) => !x)}>표 모양</button>
        <span className="pb__mut tnum">입력 {filled}칸, 빈 칸 {Math.max(0, all - filled)}칸</span>
      </div>
      {shape && (
        <div className="pb__pop" role="group" aria-label="표 모양" onKeyDown={(e) => { if (e.key === "Escape") setShape(false); }}>
          <div className="pb__poph"><b>표 모양</b><button type="button" className="btxt" onClick={() => setShape(false)}>닫기</button></div>
          <div className="mx__shape">{pick("tab", "탭", true)}{pick("r1", "행", false)}{pick("r2", "행 나누기", true)}{pick("c", "열", false)}</div>
        </div>
      )}
      <div className="mx__wrap" tabIndex={0} role="region" aria-label={`${cat.label} 단가 행렬`}>
        <table className="mx__t tnum">
          <thead>
            <tr><th scope="col" rowSpan={again ? 2 : 1}>{[m.r1, m.r2].filter(Boolean).map(label).join(" × ")}</th>{cols.map((c) => <th key={c} scope="col" colSpan={again ? 2 : 1}>{text(m.c, c)}</th>)}</tr>
            {again && <tr>{cols.flatMap((c) => [<th key={`${c}1`} scope="col">1회째</th>, <th key={`${c}2`} scope="col">같은 날 2회째부터</th>])}</tr>}
          </thead>
          <tbody>
            {r1.flatMap((a) => r2.map((b) => {
              const name = [text(m.r1, a), m.r2 ? text(m.r2, b) : ""].filter(Boolean).join(" · ");
              return (
                <tr key={`${a}|${b}`}>
                  <th scope="row">{name}</th>
                  {cols.flatMap((c) => {
                    const got = cells.get(id(a, b, c)) ?? [], one = got[0], l = `${name} ${text(m.c, c)}`;
                    // 업체·메모 말고 다른 조건으로 나뉜 단가가 둘 이상이면 줄 보기에서 고친다
                    if (got.length > 1) return [<td key={c} colSpan={again ? 2 : 1}><button type="button" className="btxt" onClick={onOpenRows}>단가 {got.length}개</button></td>];
                    const price = (
                      <td key={c}><input className="inp" inputMode="numeric" aria-label={`${l} 단가`} value={one?.price ?? ""} disabled={off}
                        onChange={(e) => { const v = comma(e.target.value.slice(0, 16)); if (one) onPrice(one.key, v); else if (v) onAdd(attrsOf(a, b, c), v); }}
                        onBlur={() => { if (one && !one.price) onDrop(one.key); }} /></td>
                    );
                    return again ? [price, <td key={`${c}a`}><input className="inp" inputMode="numeric" aria-label={`${l} 같은 날 2회째부터`} value={one?.attrs[AGAIN] ?? ""} placeholder={one?.price} disabled={off || !one} onChange={(e) => one && onAgain(one.key, comma(e.target.value.slice(0, 14)))} /></td>] : [price];
                  })}
                </tr>
              );
            }))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
