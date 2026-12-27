"use client";

/**
 * 시험 표준 · 묶음 (0061, 2026-12-06 시안 2번 "목록 + 묶음 한 장").
 * 왼쪽 묶음 12개, 오른쪽 그 묶음의 시험과 금액. 금액은 시험 표준에서 오고, 빈 칸에 넣은 금액은 저장할 때 시험 표준에 적힌다.
 */
import Link from "next/link";
import { useMemo, useState } from "react";
import type { AnaSheet } from "@/lib/analysis";
import { BUNDLES, EMPTY_BUNDLE, bundlePrices, bundleState, bundleTests, inBundle, type BundleSet } from "@/lib/bundles";
import type { CatalogRow } from "@/lib/catalog";
import { useToast } from "@/components/ui/Toast";
import { useLeaveGuard } from "@/components/cro/leave-guard";

const won = (v: number) => v.toLocaleString("ko-KR");
const digits = (s: string, max = 11) => s.replace(/[^\d]/g, "").slice(0, max);
const flip = (xs: string[], v: string) => (xs.includes(v) ? xs.filter((x) => x !== v) : [...xs, v]);
const MODES: [BundleSet["mode"], string][] = [["sum", "시험 금액 합계"], ["rate", "합계에서 할인"], ["fix", "고정가"]];

export function BundleView({ initial, catalog: rows0, sheets, readOnly = false }: { initial: Record<string, BundleSet>; catalog: CatalogRow[]; sheets: Record<string, AnaSheet>; readOnly?: boolean }) {
  const [base, setBase] = useState(initial);
  const [sets, setSets] = useState(initial);
  const [catalog, setCatalog] = useState(rows0);
  /** 넣는 중인 빈 금액. "시험|동물종" */
  const [fill, setFill] = useState<Record<string, number>>({});
  const [key, setKey] = useState(BUNDLES[0].key);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const toast = useToast();

  const b = sets[key] ?? EMPTY_BUNDLE, list = bundleTests(key), name = BUNDLES.find((x) => x.key === key)!.name;
  const isDirty = (k: string) => JSON.stringify(sets[k] ?? EMPTY_BUNDLE) !== JSON.stringify(base[k] ?? EMPTY_BUNDLE) || bundleTests(k).some((t) => Object.keys(fill).some((f) => f.startsWith(`${k}|${t.id}|`)));
  useLeaveGuard({ dirty: BUNDLES.some((x) => isDirty(x.key)), what: "묶음", manual: true });
  const states = useMemo(() => Object.fromEntries(BUNDLES.map((x) => [x.key, bundleState(x.key, sets[x.key] ?? EMPTY_BUNDLE, catalog, sheets)])), [sets, catalog, sheets]);
  const st = states[key];
  const put = (p: Partial<BundleSet>) => { setSets((x) => ({ ...x, [key]: { ...(x[key] ?? EMPTY_BUNDLE), ...p } })); setErr(""); };
  // 넣는 중인 금액도 합계에 바로 더한다
  let typed = 0;
  for (const t of list) if (inBundle(b, t)) { const ps = bundlePrices(t, catalog, sheets); if (!ps.some((p) => p.perSample || p.byItem)) for (const p of ps) if (p.price == null) typed += fill[`${key}|${t.id}|${p.asked}`] ?? 0; }
  const sum = st.sum + typed;
  const total = b.mode === "fix" ? b.fixed : b.mode === "rate" ? sum - Math.floor((sum * b.rate) / 100) : sum;

  const save = async () => {
    if (b.mode === "fix" && !b.fixed) { setErr("고정가를 적어 주세요."); return; }
    setBusy(true); setErr("");
    const prices = Object.entries(fill).filter(([k]) => k.startsWith(`${key}|`)).map(([k, price]) => { const [, test, asked] = k.split("|"); return { test, asked, price }; });
    const r = await fetch("/api/cro/std-sheets", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: "bundle", key, data: b, prices }) }).catch(() => null);
    const d = (await r?.json().catch(() => null)) as { data?: BundleSet; catalog?: CatalogRow[]; error?: string } | null;
    setBusy(false);
    if (!r?.ok || !d?.data) { setErr(d?.error ?? "연결이 끊겨 저장하지 못했어요. 다시 저장해 주세요."); return; }
    const got = d.data;
    setBase((x) => ({ ...x, [key]: got })); setSets((x) => ({ ...x, [key]: got }));
    if (d.catalog) setCatalog(d.catalog);
    setFill((x) => Object.fromEntries(Object.entries(x).filter(([k]) => !k.startsWith(`${key}|`))));
    toast(prices.length ? `묶음을 저장하고 금액 ${prices.length}개를 시험 표준에 넣었어요` : "묶음을 저장했어요");
  };

  return (
    <div className="pb ss" data-open={open ? "1" : undefined}>
      <header className="pb__head"><Link className="ss__crumb" href="/cro/catalog">시험 표준</Link><h1>묶음</h1></header>
      <div className="pb__two bd__two">
        <nav className="pb__list bd__list" aria-label="묶음">
          {BUNDLES.map((x) => {
            const s = states[x.key];
            return (
              <button key={x.key} type="button" className="pb__li bd__li" aria-current={x.key === key ? "true" : undefined} onClick={() => { setKey(x.key); setOpen(true); setErr(""); }}>
                <span>{x.name}</span>
                <span className="pb__mut">시험 {s.tests}개{!s.tests ? "" : s.empty ? `, 빈 금액 ${s.empty}개` : ", 바로 쓸 수 있음"}{isDirty(x.key) ? ", 저장 전" : ""}</span>
              </button>
            );
          })}
        </nav>

        <section className="pb__sheet" aria-labelledby="bd-h">
          <button type="button" className="btxt pb__back" onClick={() => setOpen(false)}>묶음 목록</button>
          <h2 id="bd-h" className="ss__h">{name} <span className="pb__cnt">시험 {st.tests}개</span></h2>
          <table className="pb__table bd__t">
            <thead><tr><th scope="col">시험</th><th scope="col" className="r">금액 (원)</th></tr></thead>
            <tbody>
              {list.map((t) => {
                const on = inBundle(b, t);
                return (
                  <tr key={t.id} data-off={on ? undefined : "1"}>
                    <td><label className="ss__ck"><input type="checkbox" checked={on} disabled={readOnly} onChange={() => put(t.on ? { off: flip(b.off, t.id) } : { add: flip(b.add, t.id) })} /><span>{t.label}{!t.on && <small> 선택</small>}</span></label></td>
                    <td className="r">
                      {bundlePrices(t, catalog, sheets).map((p) => {
                        const id = `${key}|${t.id}|${p.asked}`, sp = /^(in vitro|해당)/.test(p.species) ? "" : p.species;
                        return (
                          <span key={p.asked} className="bd__p tnum">
                            {sp && <small>{sp}</small>}
                            {p.byItem ? <Link href="/cro/catalog/analysis">항목별 단가</Link>
                              : p.price != null ? <>{won(p.price)}{p.perSample && <small>검체당</small>}</>
                                : on ? <input className="inp" inputMode="numeric" placeholder="금액" aria-label={`${t.label} ${sp} 금액`} value={fill[id] ? won(fill[id]) : ""} disabled={readOnly} onChange={(e) => { const v = Number(digits(e.target.value)); setFill((x) => { const n = { ...x }; if (v) n[id] = v; else delete n[id]; return n; }); }} /> : "없음"}
                          </span>
                        );
                      })}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          <div className="bd__foot">
            <div className="bd__mode">
              <div className="chips" role="group" aria-label="묶음 금액">{MODES.map(([v, l]) => <button key={v} type="button" className="chip" aria-pressed={b.mode === v} disabled={readOnly} onClick={() => put({ mode: v })}>{l}</button>)}</div>
              {b.mode === "rate" && <span className="ss__pr"><input className="inp tnum bd__pct" inputMode="numeric" aria-label="할인율" value={b.rate || ""} placeholder="0" disabled={readOnly} onChange={(e) => put({ rate: Math.min(100, Number(digits(e.target.value, 3))) })} /><span>%</span></span>}
              {b.mode === "fix" && <span className="ss__pr"><input className="inp tnum" inputMode="numeric" aria-label="고정가" value={b.fixed ? won(b.fixed) : ""} placeholder="금액" disabled={readOnly} onChange={(e) => put({ fixed: Number(digits(e.target.value)) || null })} /><span>원</span></span>}
            </div>
            <p className="bd__sum tnum"><b>{total == null ? "금액 없음" : `${won(total)}원`}</b>{st.perSample > 0 && <small>수량으로 계산하는 시험 {st.perSample}개 별도</small>}</p>
            <button type="button" className="b1" disabled={readOnly || busy || !isDirty(key)} onClick={() => void save()}>{busy ? "저장 중…" : "묶음 저장"}</button>
          </div>
          {err && <p className="fld__err" role="alert">{err}</p>}
        </section>
      </div>
    </div>
  );
}
