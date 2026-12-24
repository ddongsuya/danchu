"use client";

import { ANALYSES, anaLines, anaSlots, byPlate, organCount, plateOf, sexes, type AnaUse } from "@/lib/analysis";
import "./analysis-pick.css";

/**
 * 견적서에서 개별 분석 항목을 고르는 칸 (0061). 수량 → 항목 → 고른 줄의 수량·단가·금액.
 * 단가는 기관이 "시험 표준 · 개별 분석"에 정한 값의 사본이고, 빈 단가는 이 견적서에만 적을 수 있다.
 */
const won = (v: number) => v.toLocaleString("ko-KR");
const digits = (s: string, max = 11) => s.replace(/[^\d]/g, "").slice(0, max);
const nOf = (s: string, max = 6) => Number(digits(s, max)) || 0;

export function AnaPickQ({ use, n, uid, samples0, readOnly, onChange }: { use: AnaUse; n: number; uid: string; samples0?: number; readOnly: boolean; onChange: (u: AnaUse, n: number) => void }) {
  const sp = ANALYSES[use.key], { sheet, pick } = use;
  const slots = anaSlots(use.key, sheet), lines = anaLines(use, n);
  const put = (p: Partial<AnaUse["pick"]>) => onChange({ ...use, pick: { ...pick, ...p } }, n);
  const groups = [...new Set(slots.map((x) => x.group))];
  const toggle = (id: string) => {
    if (pick.on.includes(id)) return put({ on: pick.on.filter((x) => x !== id) });
    // 패널과 그 영역의 낱개 항목은 함께 세지 않는다
    const zone = id.slice(0, id.indexOf("|") + 1);
    const rest = sp.panel && ANALYSES[use.key].areas.some(([a]) => zone === `${a}|`) ? pick.on.filter((x) => !x.startsWith(zone) || (id.endsWith("|패널") ? false : !x.endsWith("|패널"))) : pick.on;
    put({ on: [...rest, id] });
  };
  const has = (re: RegExp) => pick.on.some((id) => re.test(id));
  const [m, f] = sexes(n, pick);
  const Num = ({ k, label, value, ph, set }: { k: string; label: string; value: number | null; ph?: string; set: (v: string) => void }) => (
    <label className="fld" htmlFor={`${uid}-${k}`}><span className="fld__lab">{label}</span><input id={`${uid}-${k}`} className="inp tnum" inputMode="numeric" value={value ?? ""} placeholder={ph ?? "0"} disabled={readOnly} onChange={(e) => set(digits(e.target.value, 6))} /></label>
  );
  const plate = byPlate(sheet) ? plateOf(n, sheet.cap) : null;
  const geneQty = sp.m !== "유전자 수" || (sheet.basis["qPCR 계산"] === "유전자 × 샘플" && has(/^측정\|qPCR/));

  return (
    <div className="ap">
      <div className="ap__nums">
        {sp.n && Num({ k: "n", label: samples0 && samples0 !== n ? `${sp.n} (요청 ${samples0})` : sp.n, value: n || null, set: (v) => onChange(use, Number(v)) })}
        {sp.m && geneQty && Num({ k: "m", label: sp.m, value: pick.m || null, set: (v) => put({ m: Number(v) }) })}
        {sp.histo && Num({ k: "f", label: "암컷 수", value: pick.female, ph: String(f), set: (v) => put({ female: v ? Number(v) : null }) })}
        {sp.histo && Num({ k: "o", label: "마리당 장기 수", value: pick.organs, ph: m && f ? `수컷 ${organCount(sheet, "M")}, 암컷 ${organCount(sheet, "F")}` : String(organCount(sheet, f ? "F" : "M")), set: (v) => put({ organs: v ? Number(v) : null }) })}
        {pick.on.includes("qc|QC") && sheet.qcCycle !== "견적 1건에 1회" && !(sheet.qcCycle === "런(측정)마다" && sheet.cap && byPlate(sheet)) && Num({ k: "r", label: sheet.qcCycle === "하루 1회" ? "측정한 날 수" : "런 수", value: pick.runs || null, set: (v) => put({ runs: Number(v) }) })}
      </div>

      {plate && <p className="ap__plate tnum">플레이트 {won(plate.plates)}장, 남는 자리 {won(plate.spare)}개</p>}

      <div className="ap__groups">
        {groups.map((g) => (
          <div key={g} className="ap__g" role="group" aria-label={g}>
            <b>{g}</b>
            <div className="chips">{slots.filter((x) => x.group === g).map((x) => <button key={x.id} type="button" className="chip" aria-pressed={pick.on.includes(x.id)} disabled={readOnly} onClick={() => toggle(x.id)}>{x.id.endsWith("|패널") ? "패널" : x.label}</button>)}</div>
          </div>
        ))}
      </div>

      {lines.length > 0 && (
        <div className="ap__wrap">
          <table className="ap__t tnum">
            <thead><tr><th scope="col">항목</th><th scope="col" className="r">수량</th><th scope="col" className="r">단가 (원)</th><th scope="col" className="r">금액 (원)</th></tr></thead>
            <tbody>
              {lines.map((l) => (
                <tr key={l.id}>
                  <td>{l.label}<small>{l.unit}</small></td>
                  <td className="r"><input className="inp" inputMode="numeric" aria-label={`${l.label} 수량`} value={l.qty || ""} placeholder="0" disabled={readOnly} onChange={(e) => put({ qty: { ...pick.qty, [l.id]: nOf(e.target.value) } })} /></td>
                  <td className="r">{l.free ? "무료" : <input className="inp ap__p" inputMode="numeric" aria-label={`${l.label} 단가`} value={l.price == null ? "" : won(l.price)} placeholder="금액" data-empty={l.price == null ? "1" : undefined} disabled={readOnly} onChange={(e) => { const v = digits(e.target.value), price = { ...sheet.price }; if (v) price[l.id] = Number(v); else delete price[l.id]; onChange({ ...use, sheet: { ...sheet, price } }, n); }} />}</td>
                  <td className="r">{l.price == null ? "금액 없음" : won(l.amount)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot><tr><td colSpan={3}>합계</td><td className="r">{won(lines.reduce((a, l) => a + l.amount, 0))}</td></tr></tfoot>
          </table>
        </div>
      )}
      {Object.keys(pick.qty).length > 0 && !readOnly && <button type="button" className="btxt ap__reset" onClick={() => put({ qty: {} })}>수량 다시 계산</button>}
    </div>
  );
}
