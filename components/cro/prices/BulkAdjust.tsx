"use client";

/** 단가 일괄 조정 (2026-12-06 시안 7번). 전체, 분류, 동물 공급 업체마다 %. 표에만 넣고 저장은 따로 누른다 */
import { useState } from "react";
import type { Adjust, SheetCat } from "@/lib/price-sheet";

const UNITS = [1, 10, 100, 1000];
const clean = (s: string) => { const t = s.replace(/[^\d.-]/g, "").replace(/(?!^)-/g, ""); return t.slice(0, 6); };
const pct = (s: string | undefined): number | null => { const v = s && /\d/.test(s) ? Number(s) : NaN; return Number.isFinite(v) && v > -100 && v <= 300 ? v : null; };

export function BulkAdjust({ cats, suppliers, countOf, onApply, onClose }: { cats: SheetCat[]; /** 단가가 있는 공급 업체. 빈 글자는 업체 미지정 */ suppliers: string[]; /** 이 조정으로 바뀌는 단가 수 */ countOf: (a: Adjust) => number; onApply: (a: Adjust) => void; onClose: () => void }) {
  const [all, setAll] = useState(""), [cs, setCs] = useState<Record<string, string>>({}), [ss, setSs] = useState<Record<string, string>>({}), [unit, setUnit] = useState(10);
  const nums = (x: Record<string, string>) => Object.fromEntries(Object.entries(x).flatMap(([k, v]) => { const n = pct(v); return n == null ? [] : [[k, n]]; }));
  const a: Adjust = { all: pct(all), cats: nums(cs), suppliers: nums(ss), unit };
  const bad = [all, ...Object.values(cs), ...Object.values(ss)].some((v) => v !== "" && pct(v) == null);
  const n = bad ? 0 : countOf(a);
  const field = (label: string, value: string, ph: string, on: (v: string) => void, sub = false) => (
    <label key={label} className="ba__row" data-sub={sub ? "1" : undefined}><span>{label}</span><span className="ba__in"><input className="inp tnum" inputMode="text" aria-label={`${label} 조정 %`} value={value} placeholder={ph || "0"} onChange={(e) => on(clean(e.target.value))} /> %</span></label>
  );
  return (
    <section className="pb__pop ba" aria-label="일괄 조정" onKeyDown={(e) => { if (e.key === "Escape") onClose(); }}>
      <div className="pb__poph"><b>일괄 조정</b><button type="button" className="btxt" onClick={onClose}>닫기</button></div>
      <div className="ba__list">
        {field("전체", all, "", setAll)}
        {cats.flatMap((c) => [
          field(c.label, cs[c.k] ?? "", all, (v) => setCs((x) => ({ ...x, [c.k]: v }))),
          ...(c.k === "animal" ? suppliers.map((s) => field(`${c.label} · ${s || "업체 미지정"}`, ss[s] ?? "", cs[c.k] || all, (v) => setSs((x) => ({ ...x, [s]: v })), true)) : []),
        ])}
      </div>
      {bad && <p className="fld__err" role="alert">-99부터 300까지 숫자로 적어 주세요.</p>}
      <div className="ba__foot">
        <label className="ba__unit"><span>반올림</span><select className="sel" value={unit} onChange={(e) => setUnit(Number(e.target.value))}>{UNITS.map((u) => <option key={u} value={u}>{u.toLocaleString("ko-KR")}원</option>)}</select></label>
        <button type="button" className="b1 bsm" disabled={!n} onClick={() => onApply(a)}>단가 {n}개 바꾸기</button>
      </div>
    </section>
  );
}
