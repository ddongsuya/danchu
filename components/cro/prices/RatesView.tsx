"use client";

/**
 * 독성·PK의 추가·차감 단가표 (2026-12-23). 왼쪽 시험, 오른쪽 그 시험의 단가.
 * 견적서에서 군·동물 수·채혈·평가항목이 기관 표준과 달라지면 이 단가로 금액을 더하거나 뺀다.
 * 시험 표준 서랍의 "추가·차감 단가"와 같은 값이다 (cro_quote_rates).
 */
import Link from "next/link";
import { useState } from "react";
import type { CatalogRow } from "@/lib/catalog";
import type { Kind } from "@/lib/kind-design";
import { defaultRates, kindSummary, pkRates, standardGroups, testFromCatalog, type Rate } from "@/lib/quote-doc";
import { RateRow } from "@/components/cro/catalog/TestList";
import { useLeaveGuard } from "@/components/cro/leave-guard";
import { useToast } from "@/components/ui/Toast";

const won = (v: number) => v.toLocaleString("ko-KR");
let seq = 0;

export function RatesView({ kind, rows, initial, readOnly = false }: { kind: Extract<Kind, "tox" | "pk">; rows: CatalogRow[]; initial: Record<string, Rate[]>; readOnly?: boolean }) {
  const keys = [...new Set(rows.map((r) => r.item_key))];
  const of = (k: string) => rows.filter((r) => r.item_key === k);
  const start = (k: string): Rate[] => (kind === "pk" ? pkRates(initial[k] ?? []) : initial[k]?.length ? initial[k] : defaultRates(of(k).some((r) => standardGroups(r).length > 0)));
  const [base, setBase] = useState<Record<string, Rate[]>>(() => Object.fromEntries(keys.map((k) => [k, start(k)])));
  const [all, setAll] = useState(base);
  const [key, setKey] = useState(keys[0] ?? "");
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const toast = useToast();
  const isDirty = (k: string) => JSON.stringify(all[k]) !== JSON.stringify(base[k]);
  useLeaveGuard({ dirty: keys.some(isDirty), what: "추가·차감 단가", manual: true });

  if (!keys.length) return <div className="pb"><p className="pb__mut">시험 표준에 담은 시험이 없어요. <Link href="/cro/catalog">시험 표준 열기</Link></p></div>;
  const list = all[key], item = of(key), species = [...new Set(item.flatMap((r) => r.species))].filter((x) => !x.startsWith("in vitro"));
  const put = (next: Rate[]) => { setAll((x) => ({ ...x, [key]: next })); setErr(""); };
  const add = (k: "flat" | "qty") => put([...list, { id: `r${Date.now().toString(36)}${++seq}`, kind: k, label: "", unit: k === "qty" ? "건" : "시험", add: null, deduct: null, shown: "" }]);
  const save = async () => {
    setBusy(true); setErr("");
    const rates = list.filter((r) => r.label.trim());
    const r = await fetch("/api/cro/rates", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ itemKey: key, rates }) }).catch(() => null);
    const d = (await r?.json().catch(() => null)) as { error?: string } | null;
    setBusy(false);
    if (!r?.ok) { setErr(d?.error ?? "연결이 끊겨 저장하지 못했어요. 다시 저장해 주세요."); return; }
    setAll((x) => ({ ...x, [key]: rates })); setBase((x) => ({ ...x, [key]: rates }));
    toast(`${item[0].item} 단가를 저장했어요`);
  };
  const cats = [...new Set(keys.map((k) => of(k)[0].category))];

  return (
    <div className="pb" data-open={open ? "1" : undefined}>
      <div className="pb__two rv__two">
        <nav className="pb__list rv__list" aria-label="시험">
          {cats.map((c) => (
            <div key={c}>
              {cats.length > 1 && <p className="pb__mut rv__cat">{c}</p>}
              {keys.filter((k) => of(k)[0].category === c).map((k) => {
                const n = all[k].filter((r) => r.add != null).length;
                return <button key={k} type="button" className="pb__li" aria-current={k === key ? "true" : undefined} onClick={() => { setKey(k); setOpen(true); setErr(""); }}><span>{of(k)[0].item}</span><span className="pb__mut">{isDirty(k) ? "저장 전" : n ? `단가 ${n}개` : ""}</span></button>;
              })}
            </div>
          ))}
        </nav>
        <section className="pb__sheet" aria-labelledby="rv-h">
          <button type="button" className="btxt pb__back" onClick={() => setOpen(false)}>시험 목록</button>
          <div className="pb__bar"><h2 id="rv-h">{item[0].item}</h2><Link className="btxt pb__edit rv__std" href={`/cro/catalog?item=${encodeURIComponent(key)}`}>시험 표준 열기</Link></div>
          <ul className="rv__cond">
            {item.map((r) => {
              const t = testFromCatalog(r, []);
              const g = standardGroups(r), what = kind === "pk" ? kindSummary(t) : g.length ? `${g.length}군, ${g.reduce((a, x) => a + x.m + x.f + x.rm + x.rf, 0)}마리` : "";
              return <li key={r.id}><span>{[r.species.join("·"), r.dosing, what].filter(Boolean).join(" · ")}</span><b className="tnum">{t.std.price ? `표준가 ${won(t.std.price)}원` : "표준가 없음"}</b></li>;
            })}
          </ul>
          <div className="td__rates">
            <span aria-hidden="true" /><span className="td__rh" aria-hidden="true">추가</span><span className="td__rh" aria-hidden="true">차감</span>
            {list.map((r) => <RateRow key={r.id} r={r} species={species} onChange={(p) => put(list.map((x) => (x.id === r.id ? { ...x, ...p } : x)))} />)}
          </div>
          <p className="rv__add"><button type="button" className="b2 bsm" disabled={readOnly} onClick={() => add("flat")}>평가항목 추가</button><button type="button" className="b2 bsm" disabled={readOnly} onClick={() => add("qty")}>수량 항목 추가</button></p>
          {err && <p className="fld__err" role="alert">{err}</p>}
          <div className="pb__foot"><span /><button type="button" className="b1 pb__save" disabled={readOnly || busy || !isDirty(key)} onClick={() => void save()}>{busy ? "저장 중…" : "저장"}</button></div>
        </section>
      </div>
    </div>
  );
}
