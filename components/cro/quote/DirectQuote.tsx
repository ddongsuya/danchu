"use client";

import { useRouter } from "next/navigation";
import Link from "next/link";
import { useMemo, useState } from "react";
import { X } from "@phosphor-icons/react";
import type { CatalogRow } from "@/lib/catalog";
import { RECOVERY_KEY } from "@/lib/companions";
import type { AnaSheet } from "@/lib/analysis";
import { BUNDLES, EMPTY_BUNDLE, bundlePrices, bundleTests, inBundle, type BundleSet } from "@/lib/bundles";
import { directTest, priceMissing, withAnalysis, type Common } from "@/lib/quote-checks";
import type { Rate } from "@/lib/quote-doc";
import { CATS } from "@/lib/rfq-schema";
import { kindOfCategory } from "@/lib/study-kinds";

/**
 * 견적서 직접 만들기 (12-17 시안 "직접 만들기"). 전화·메일 문의를 견적서로 만든다.
 * 고객사, 시험, 공통 조건을 한 화면에서 고르면 받은 요청으로 만든 것과 같은 확인할 곳 화면으로 간다.
 * 회복시험은 반복투여를 넣은 뒤 확인할 곳에서 기간을 골라 별도 줄로 붙인다.
 */

const n = (v: number) => v.toLocaleString("ko-KR");
const uniq = (xs: string[]) => [...new Set(xs.filter(Boolean))];

export type DirectCompany = { id: string; name: string; contacts: { id: string; name: string }[] };
type Props = { catalog: CatalogRow[]; rates: Record<string, Rate[]>; /** 개별 분석 단가와 저장한 묶음 (0061) */ sheets?: Record<string, AnaSheet>; bundles?: Record<string, BundleSet>; companies: DirectCompany[]; crm: { companyId: string | null; contactId: string | null; client: string; dealId?: string | null } | null; readOnly?: boolean };

export function DirectQuote({ catalog, rates, sheets = {}, bundles = {}, companies, crm, readOnly = false }: Props) {
  const router = useRouter();
  const rows = useMemo(() => catalog.filter((c) => c.available && c.item_key !== RECOVERY_KEY), [catalog]);
  const cats = CATS.filter((k) => rows.some((c) => c.category === k));
  const [client, setClient] = useState(crm?.client ?? "");
  const [contact, setContact] = useState(() => companies.find((c) => c.id === crm?.companyId)?.contacts.find((x) => x.id === crm?.contactId)?.name ?? "");
  const [substance, setSubstance] = useState("");
  const [on, setOn] = useState<string[]>(cats.slice(0, 1));
  /** 고른 시험. 묶음에서 동물종이 정해진 시험은 "id@동물종" */
  const [ids, setIds] = useState<string[]>([]);
  const [bundle, setBundle] = useState("");
  const [manual, setManual] = useState<string[]>([]);
  const [own, setOwn] = useState("");
  const [common, setCommon] = useState<Common>({ species: "", route: "", glp: "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const shown = cats.filter((k) => on.includes(k));
  const idOf = (x: string) => x.split("@")[0];
  const make = (c: CatalogRow, a: Common) => withAnalysis(directTest(c, rates[c.item_key] ?? [], a), sheets);
  const tests = ids.flatMap((x) => { const c = rows.find((r) => r.id === idOf(x)); return c ? [make(c, x.includes("@") ? { ...common, species: x.slice(x.indexOf("@") + 1) } : common)] : []; });
  const none = tests.filter(priceMissing).length + manual.length;
  const total = tests.length + manual.length;
  const company = companies.find((c) => c.name.trim() === client.trim());
  const routesOf = (c: CatalogRow) => (c.routes.length ? c.routes : c.route ? [c.route] : []);
  const species = uniq(rows.flatMap((c) => c.species)).filter((x) => !x.startsWith("in vitro")), routes = uniq(rows.flatMap(routesOf)).filter((x) => !x.startsWith("해당 없음"));

  // 분야를 끄면 그 분야에서 고른 시험도 뺀다 (보이지 않는 시험이 견적서에 들어가지 않게)
  const toggleCat = (k: string) => {
    if (on.includes(k)) setIds(ids.filter((id) => rows.find((c) => c.id === idOf(id))?.category !== k));
    setOn(on.includes(k) ? on.filter((x) => x !== k) : [...on, k]);
  };
  // 묶음을 고르면 그 시험을 체크하고, 시험 표준에 없는 시험은 이름만 넣는다
  const pickBundle = (key: string) => {
    setBundle(key);
    const b = bundles[key] ?? EMPTY_BUNDLE;
    if (!key) { setIds([]); setManual([]); return; }
    const next: string[] = [], miss: string[] = [];
    for (const t of bundleTests(key)) {
      if (!inBundle(b, t)) continue;
      for (const p of bundlePrices(t, rows, sheets)) {
        if (!p.rowId) miss.push(p.asked ? `${t.label} (${p.asked})` : t.label);
        else next.push(p.asked ? `${p.rowId}@${p.species}` : p.rowId);
      }
    }
    setIds([...new Set(next)]); setManual(miss.slice(0, 10));
    setOn(cats.filter((k) => next.some((x) => rows.find((r) => r.id === idOf(x))?.category === k)));
  };
  const usable = BUNDLES.filter((b) => bundleTests(b.key).some((t) => inBundle(bundles[b.key] ?? EMPTY_BUNDLE, t)));
  const add = () => { const s = own.trim().slice(0, 120); if (s && !manual.includes(s) && manual.length < 10) setManual([...manual, s]); setOwn(""); };

  const create = async () => {
    setBusy(true); setErr("");
    const who = company?.contacts.find((x) => x.name.trim() === contact.trim());
    const kinds = uniq(shown.map(kindOfCategory));
    const r = await fetch("/api/cro/docs", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        catalogIds: ids, manual, bundle, kind: kinds.length === 1 ? kinds[0] : "tox", common, client, substance,
        memo: contact.trim() && !who ? `담당자 ${contact.trim()}` : "",
        companyId: company?.id ?? null, contactId: who?.id ?? null, dealId: company && company.id === crm?.companyId ? crm?.dealId : null,
      }),
    }).catch(() => null);
    const d = (await r?.json().catch(() => ({}))) as { id?: string; error?: string } | undefined;
    if (!r?.ok || !d?.id) { setBusy(false); setErr(d?.error || "견적서를 만들지 못했어요. 네트워크를 확인하고 다시 시도해 주세요."); return; }
    router.replace(`/cro/docs/${d.id}/check`);
  };

  return (
    <div className="qc">
      <header className="ph"><div><h1>견적서 직접 만들기</h1></div></header>
      <div className="qc__grid">
        <div className="qc__main">
          <section className="card card--pad" aria-labelledby="dq-who">
            <div className="qc__h"><h2 id="dq-who">고객사</h2></div>
            <div className="dq__two">
              <label className="fld"><span className="fld__lab">회사</span><input className="inp" list="dq-co" value={client} maxLength={200} disabled={readOnly} onChange={(e) => setClient(e.target.value)} /></label>
              <label className="fld"><span className="fld__lab">담당자</span><input className="inp" list="dq-ct" value={contact} maxLength={80} disabled={readOnly} onChange={(e) => setContact(e.target.value)} /></label>
              <label className="fld dq__wide"><span className="fld__lab">시험물질</span><input className="inp" value={substance} maxLength={200} disabled={readOnly} onChange={(e) => setSubstance(e.target.value)} /></label>
            </div>
            <datalist id="dq-co">{companies.map((c) => <option key={c.id} value={c.name} />)}</datalist>
            <datalist id="dq-ct">{company?.contacts.map((c) => <option key={c.id} value={c.name} />)}</datalist>
          </section>

          <section className="card card--pad" aria-labelledby="dq-tests">
            <div className="qc__h"><h2 id="dq-tests">시험 <span>{total}건</span></h2></div>
            {rows.length > 0 && (
              <label className="fld dq__bundle"><span className="fld__lab">묶음</span>
                <select className="sel" value={bundle} disabled={readOnly} onChange={(e) => pickBundle(e.target.value)}><option value="">고르지 않음</option>{usable.map((b) => <option key={b.key} value={b.key}>{b.name}</option>)}</select>
              </label>
            )}
            {cats.length > 0 ? (
              <>
                <div className="chips" role="group" aria-label="시험 종류">{cats.map((k) => <button key={k} type="button" className="chip" aria-pressed={on.includes(k)} disabled={readOnly} onClick={() => toggleCat(k)}>{k}</button>)}</div>
                <div className="dq__list" role="group" aria-label="기관 시험" tabIndex={0}>{shown.map((k) => (
                  <table key={k} className="dq__t">
                    <caption>{k}</caption>
                    <thead><tr><th scope="col">기관 시험</th><th scope="col">기준 조건</th><th scope="col">표준가</th></tr></thead>
                    <tbody>{rows.filter((c) => c.category === k).map((c) => {
                      const t = make(c, { species: "", route: "", glp: "" }), byItem = !!t.kd?.other?.ana?.use;
                      return (
                        <tr key={c.id}>
                          <td><label><input type="checkbox" checked={ids.some((x) => idOf(x) === c.id)} disabled={readOnly} onChange={(e) => setIds(e.target.checked ? [...ids, c.id] : ids.filter((x) => idOf(x) !== c.id))} />{t.title}</label></td>
                          <td>{[c.species[0], routesOf(c)[0], c.glp === "both" ? "GLP·Non-GLP" : c.glp].filter((x) => x && !x.startsWith("해당 없음")).join(" · ")}</td>
                          <td className="tnum">{byItem ? "항목별 단가" : t.std.price == null || (priceMissing(t) && c.unit !== "per_sample") ? "금액 없음" : `${n(t.std.price)}원`}</td>
                        </tr>
                      );
                    })}</tbody>
                  </table>
                ))}</div>
              </>
            ) : <p className="qc__muted">시험 표준에 담은 시험이 없어요. <Link className="qc__lk" href="/cro/catalog">시험 표준 열기</Link></p>}
            {manual.length > 0 && <ul className="qc__lines dq__own">{manual.map((m) => <li key={m}><div><b>{m}</b></div><button type="button" className="b2 bsm" aria-label={`${m} 빼기`} onClick={() => setManual(manual.filter((x) => x !== m))}><X size={14} aria-hidden="true" /></button></li>)}</ul>}
            <label className="fld dq__add"><span className="fld__lab">목록에 없는 시험</span>
              <span><input className="inp" value={own} maxLength={120} placeholder="시험 이름" disabled={readOnly} onChange={(e) => setOwn(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); add(); } }} /><button type="button" className="b2" disabled={readOnly || !own.trim()} onClick={add}>추가</button></span>
            </label>
          </section>
        </div>

        <aside className="card card--pad qc__sum" aria-labelledby="dq-common">
          <div className="qc__h"><h2 id="dq-common">공통 조건</h2></div>
          <label className="fld"><span className="fld__lab">동물종</span><input className="inp" list="dq-sp" value={common.species} placeholder="기관 기준" maxLength={60} disabled={readOnly} onChange={(e) => setCommon({ ...common, species: e.target.value.trimStart() })} /></label>
          <label className="fld"><span className="fld__lab">투여 경로</span><input className="inp" list="dq-rt" value={common.route} placeholder="기관 기준" maxLength={60} disabled={readOnly} onChange={(e) => setCommon({ ...common, route: e.target.value.trimStart() })} /></label>
          <label className="fld"><span className="fld__lab">GLP 여부</span><select className="sel" value={common.glp} disabled={readOnly} onChange={(e) => setCommon({ ...common, glp: e.target.value })}><option value="">기관 기준</option><option>GLP</option><option>Non-GLP</option></select></label>
          <datalist id="dq-sp">{species.map((x) => <option key={x} value={x} />)}</datalist>
          <datalist id="dq-rt">{routes.map((x) => <option key={x} value={x} />)}</datalist>
          <dl>
            <dt>고른 시험</dt><dd className="tnum">{total}건</dd>
            <dt>표준가 있음</dt><dd className="tnum">{total - none}건</dd>
            <dt>금액 없음</dt><dd className="tnum">{none}건</dd>
          </dl>
          {err && <p role="alert" className="qc__err">{err}</p>}
          <button type="button" className="b1" disabled={readOnly || busy || !total || !client.trim()} onClick={() => void create()}>{busy ? "만드는 중…" : "초안 만들기"}</button>
          <Link className="b2" href="/cro/docs">견적서 목록으로</Link>
        </aside>
      </div>
    </div>
  );
}
