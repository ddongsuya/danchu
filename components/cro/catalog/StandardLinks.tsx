"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Chevron } from "@/components/Chevron";
import { catalogItems, itemKey, newVariant, type CatalogRow } from "@/lib/catalog";
import { RECOVERY_KEY, TK_KEY, TK_SAMPLING, isRepeatDose, mixedIn, splitStandard } from "@/lib/companions";
import { Money, postJson, priceOf } from "./TestList";

/**
 * 본시험과 따로 관리하는 회복시험·TK 표준의 연결 (2026-12-22, lib/companions).
 * 본시험에서는 연결된 표준을 보이고 섞인 금액을 나눈다. 회복시험·TK에서는 어느 본시험에 쓰는지 고른다.
 */
const won = (v: number) => v.toLocaleString("ko-KR");
const HOSTS = catalogItems().filter((x) => isRepeatDose(x.category, x.item));

/** 회복시험·TK 표준의 칸: 본시험, TK 채혈 방식 */
export function CompanionFields({ row, onChange, disabled }: { row: CatalogRow; onChange: (p: Partial<CatalogRow>) => void; disabled?: boolean }) {
  if (row.item_key !== RECOVERY_KEY && row.item_key !== TK_KEY) return null;
  const put = (k: string, v: string) => onChange({ extra: { ...row.extra, [k]: v } });
  const Sel = ({ k, label, all, opts }: { k: string; label: string; all: string; opts: [string, string][] }) => (
    <div className="fld">
      <label className="fld__lab" htmlFor={`${row.id}-${k}`}>{label}</label>
      <div className="selwrap">
        <select id={`${row.id}-${k}`} className="sel" value={String(row.extra?.[k] ?? "")} disabled={disabled} onChange={(e) => put(k, e.target.value)}>
          <option value="">{all}</option>
          {opts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select><Chevron size={16} className="" />
      </div>
    </div>
  );
  return (
    <div className="tf__grid">
      {Sel({ k: "host", label: "본시험", all: "모든 반복투여시험", opts: HOSTS.map((h) => [h.key, h.item]) })}
      {row.item_key === TK_KEY && Sel({ k: "sampling", label: "채혈 방식", all: "미정", opts: TK_SAMPLING.map((x) => [x, x]) })}
    </div>
  );
}

/** 본시험 화면의 "회복시험·TK" 칸 */
export function LinkedStandards({ row, linked, dirty, readOnly, onSplit }: { row: CatalogRow; linked: CatalogRow[]; dirty: boolean; readOnly: boolean; onSplit: (host: CatalogRow) => void }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [open, setOpen] = useState<"recovery" | "tk" | null>(null);
  const [rep, setRep] = useState<number | null>(null);
  const [conds, setConds] = useState<(number | null)[]>([]);
  const mixed = mixedIn(row);
  const list = linked.filter((r) => !r.extra?.host || r.extra.host === row.item_key);
  const post = (rows: CatalogRow[]) => postJson<{ rows?: CatalogRow[] }>("/api/cro/catalog", { rows, removed: [] });

  const add = async () => {
    setBusy(true); setErr("");
    try {
      const it = catalogItems().find((x) => x.key === RECOVERY_KEY)!;
      const before = new Set(linked.map((r) => r.id));
      const d = await post([...linked.filter((r) => r.item_key === RECOVERY_KEY), newVariant(it, { glp: row.glp, species: [...row.species], route: row.route, routes: [...(row.routes ?? [])], groups_ctrl: 1, groups_test: 1, extra: { host: row.item_key }, source: "manual" })]);
      const made = d.rows?.find((r) => r.item_key === RECOVERY_KEY && !before.has(r.id));
      if (made) router.push(`/cro/catalog/tox/${made.id}`);
    } catch (e) { setErr((e as Error).message); setBusy(false); }
  };
  const split = async () => {
    const r = open && rep ? splitStandard(row, open, { rep, conds: conds.map((x) => x ?? 0) }) : null;
    if (!r) { setErr("본시험 금액보다 작은 금액을 모든 칸에 적어 주세요."); return; }
    setBusy(true); setErr("");
    try {
      await post([r.host, r.made]);
      onSplit(r.host);
      setOpen(null);
      router.refresh();
    } catch (e) { setErr((e as Error).message); }
    setBusy(false);
  };

  return (
    <section aria-labelledby="tx-linked" className="tx__sec">
      <div className="ms__sec"><h2 id="tx-linked">회복시험·TK</h2></div>
      <div className="tx__body">
        {mixed.map((m) => (
          <div key={m} className="tx__mixed">
            <p><b>{m === "recovery" ? `회복시험 ${row.recovery_weeks}주` : "TK"}</b> 본시험 표준가에 포함</p>
            {open === m ? (
              <div className="tx__split">
                <Money id="tx-split" label={`${m === "recovery" ? "회복시험" : "TK"} 금액`} value={rep} onChange={setRep} />
                {(row.cond_prices ?? []).map((c, i) => <Money key={i} id={`tx-split-${i}`} label={`${c.species ?? c.route} 금액`} value={conds[i] ?? null} onChange={(v) => setConds((s) => (row.cond_prices ?? []).map((_, j) => (j === i ? v : s[j] ?? null)))} />)}
                <p className="ms__mut ms__num">본시험 {won(Math.max(0, (priceOf(row) ?? 0) - (rep ?? 0)))}원</p>
                <div className="tx__acts"><button type="button" className="b1 bsm" disabled={busy} onClick={() => void split()}>{busy ? "나누는 중…" : "나누기"}</button><button type="button" className="b2 bsm" onClick={() => setOpen(null)}>취소</button></div>
              </div>
            ) : <button type="button" className="b2 bsm" disabled={readOnly || dirty || priceOf(row) == null} onClick={() => { setOpen(m); setRep(null); setConds([]); setErr(""); }}>{dirty ? "저장한 뒤 나누기" : "따로 나누기"}</button>}
          </div>
        ))}
        {list.length > 0 && (
          <ul className="tx__linked">
            {list.map((r) => {
              const p = priceOf(r);
              return (
                <li key={r.id}>
                  <Link href={r.item_key === RECOVERY_KEY ? `/cro/catalog/tox/${r.id}` : `/cro/catalog?item=${encodeURIComponent(itemKey(r.category, r.item))}`}>{r.item_key === RECOVERY_KEY ? `회복시험 ${r.recovery_weeks ? `${r.recovery_weeks}주` : "기간 미정"}` : `TK${r.extra?.sampling ? ` ${String(r.extra.sampling)}` : ""}`}</Link>
                  <span className="ms__mut">{r.species.join(", ")}</span>
                  <span className="ms__num">{p != null ? `${won(p)}원${r.unit === "per_sample" ? "/검체" : ""}` : "금액 없음"}</span>
                </li>
              );
            })}
          </ul>
        )}
        {!mixed.includes("recovery") && <button type="button" className="b2 bsm" disabled={readOnly || busy || dirty} onClick={() => void add()}>회복시험 추가</button>}
        {err && <p role="alert" className="fld__err">{err}</p>}
      </div>
    </section>
  );
}
