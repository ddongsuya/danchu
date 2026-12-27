"use client";

import { useRouter } from "next/navigation";
import Link from "next/link";
import { useMemo, useState } from "react";
import { X } from "@phosphor-icons/react";
import type { CatalogRow } from "@/lib/catalog";
import { RECOVERY_KEY } from "@/lib/companions";
import type { AnaSheet } from "@/lib/analysis";
import { BUNDLES, EMPTY_BUNDLE, bundlePrices, bundleTests, inBundle, type BundleSet } from "@/lib/bundles";
import { directDesign, priceMissing, type Common, type DirectDesign } from "@/lib/quote-checks";
import { kindOfRow, kindSummary, rateGaps, testLines, type DocTest, type Rate } from "@/lib/quote-doc";
import { PK_COLLECT, PK_MATRIX, PK_TIMES, type Kind, type PkCollect } from "@/lib/kind-design";
import { CATS } from "@/lib/rfq-schema";

/**
 * 견적서 직접 만들기 (12-17 시안 "직접 만들기"). 전화·메일 문의를 견적서로 만든다.
 * 갈래마다 견적의 출발점이 달라 고르는 것도 다르다: 독성 = 시험과 조건, 효력 = 질환 모델과 군, 약동학 = 채혈 설계, 개별 분석 = 분석과 검체 수.
 * 한 견적서에 여러 갈래를 함께 담을 수 있다. 고르면 받은 요청으로 만든 것과 같은 확인할 곳 화면으로 간다.
 * 회복시험은 반복투여를 넣은 뒤 확인할 곳에서 기간을 골라 별도 줄로 붙인다.
 */

const n = (v: number) => v.toLocaleString("ko-KR");
const KINDS: [Kind, string][] = [["tox", "독성"], ["pd", "효력"], ["pk", "PK"], ["other", "개별 분석"]];
const uniq = (xs: string[]) => [...new Set(xs.filter(Boolean))];

export type DirectCompany = { id: string; name: string; contacts: { id: string; name: string }[] };
type Props = { catalog: CatalogRow[]; rates: Record<string, Rate[]>; /** 개별 분석 단가와 저장한 묶음 (0061) */ sheets?: Record<string, AnaSheet>; bundles?: Record<string, BundleSet>; companies: DirectCompany[]; crm: { companyId: string | null; contactId: string | null; client: string; dealId?: string | null } | null; readOnly?: boolean };

export function DirectQuote({ catalog, rates, sheets = {}, bundles = {}, companies, crm, readOnly = false }: Props) {
  const router = useRouter();
  const rows = useMemo(() => catalog.filter((c) => c.available && c.item_key !== RECOVERY_KEY), [catalog]);
  const kinds = KINDS.filter(([k]) => rows.some((c) => kindOfRow(c) === k));
  const [kind, setKind] = useState<Kind>(kinds[0]?.[0] ?? "tox");
  const inKind = rows.filter((c) => kindOfRow(c) === kind);
  const cats = CATS.filter((k) => inKind.some((c) => c.category === k));
  const [client, setClient] = useState(crm?.client ?? "");
  const [contact, setContact] = useState(() => companies.find((c) => c.id === crm?.companyId)?.contacts.find((x) => x.id === crm?.contactId)?.name ?? "");
  const [substance, setSubstance] = useState("");
  /** 분야. 비우면 이 갈래 전부 */
  const [cat, setCat] = useState<string>("");
  /** 고른 시험. 묶음에서 동물종이 정해진 시험은 "id@동물종" */
  const [ids, setIds] = useState<string[]>([]);
  const [bundle, setBundle] = useState("");
  const [manual, setManual] = useState<string[]>([]);
  const [own, setOwn] = useState("");
  const [common, setCommon] = useState<Common>({ species: "", route: "", glp: "" });
  const [pd, setPd] = useState<NonNullable<DirectDesign["pd"]>>({ species: "", groups: 0, perGroup: 0 });
  const [pk, setPk] = useState<NonNullable<DirectDesign["pk"]>>({ species: "", glp: "", groups: 0, perGroup: 0, collect: "", perPoint: 0, times: [], matrix: [] });
  const [samples, setSamples] = useState(0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const shown = cats.filter((k) => !cat || cat === k);
  const design: DirectDesign = { pd, pk, other: { samples } };
  const idOf = (x: string) => x.split("@")[0];
  const make = (c: CatalogRow, a: Common, d: DirectDesign = design) => directDesign(c, rates[c.item_key] ?? [], a, d, sheets);
  const tests = ids.flatMap((x) => { const c = rows.find((r) => r.id === idOf(x)); return c ? [make(c, x.includes("@") ? { ...common, species: x.slice(x.indexOf("@") + 1) } : common)] : []; });
  const none = tests.filter((t) => priceMissing(t) || rateGaps(t).length > 0).length + manual.length;
  const sum = tests.reduce((a, t) => a + (priceMissing(t) ? 0 : testLines(t).total), 0);
  const total = tests.length + manual.length;
  const company = companies.find((c) => c.name.trim() === client.trim());
  const routesOf = (c: CatalogRow) => (c.routes.length ? c.routes : c.route ? [c.route] : []);
  const species = uniq(inKind.flatMap((c) => c.species)).filter((x) => !x.startsWith("in vitro")), routes = uniq(inKind.flatMap(routesOf)).filter((x) => !x.startsWith("해당 없음"));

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
    setCat("");
  };
  const usable = BUNDLES.filter((b) => bundleTests(b.key).some((t) => inBundle(bundles[b.key] ?? EMPTY_BUNDLE, t)));
  const add = () => { const s = own.trim().slice(0, 120); if (s && !manual.includes(s) && manual.length < 10) setManual([...manual, s]); setOwn(""); };

  const create = async () => {
    setBusy(true); setErr("");
    const who = company?.contacts.find((x) => x.name.trim() === contact.trim());
    const r = await fetch("/api/cro/docs", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        catalogIds: ids, manual, bundle, kind, common, design, client, substance,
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
            {kinds.length > 1 && <div className="seg dq__kinds" role="group" aria-label="갈래">{kinds.map(([k, label]) => { const cnt = ids.filter((x) => { const c = rows.find((r) => r.id === idOf(x)); return c && kindOfRow(c) === k; }).length; return <button key={k} type="button" aria-pressed={kind === k} onClick={() => { setKind(k); setCat(""); }}>{label}{cnt > 0 && <span className="tnum"> {cnt}</span>}</button>; })}</div>}
            {kind === "tox" && rows.length > 0 && (
              <label className="fld dq__bundle"><span className="fld__lab">묶음</span>
                <select className="sel" value={bundle} disabled={readOnly} onChange={(e) => pickBundle(e.target.value)}><option value="">고르지 않음</option>{usable.map((b) => <option key={b.key} value={b.key}>{b.name}</option>)}</select>
              </label>
            )}
            {cats.length > 0 ? (
              <>
                {cats.length > 1 && <div className="chips" role="group" aria-label="분야"><button type="button" className="chip" aria-pressed={!cat} onClick={() => setCat("")}>전체</button>{cats.map((k) => <button key={k} type="button" className="chip" aria-pressed={cat === k} onClick={() => setCat(k)}>{k}</button>)}</div>}
                <div className="dq__list" role="group" aria-label="기관 시험" tabIndex={0}>{shown.map((k) => (
                  <table key={k} className="dq__t">
                    <caption>{k}</caption>
                    <thead><tr><th scope="col">{HEAD[kind][0]}</th><th scope="col">{HEAD[kind][1]}</th><th scope="col">표준가</th></tr></thead>
                    <tbody>{inKind.filter((c) => c.category === k).map((c) => {
                      const t = make(c, { species: "", route: "", glp: "" }, {}), byItem = !!t.kd?.other?.ana?.use, none = priceMissing(t);
                      return (
                        <tr key={c.id}>
                          <td><label><input type="checkbox" checked={ids.some((x) => idOf(x) === c.id)} disabled={readOnly} onChange={(e) => setIds(e.target.checked ? [...ids, c.id] : ids.filter((x) => idOf(x) !== c.id))} />{t.title}</label></td>
                          <td>{stdText(kind, c, t)}</td>
                          <td className="tnum">{none && byItem ? "항목별 단가" : none ? (c.unit === "per_sample" && c.std_price ? `검체당 ${n(c.std_price)}원` : "금액 없음") : `${n(testLines(t).total)}원`}</td>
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
          <div className="qc__h"><h2 id="dq-common">{HEAD[kind][2]}</h2></div>
          {kind === "pd" && (
            <>
              <label className="fld"><span className="fld__lab">동물종</span><input className="inp" list="dq-sp" value={pd.species} placeholder="기관 기준" maxLength={60} disabled={readOnly} onChange={(e) => setPd({ ...pd, species: e.target.value.trimStart() })} /></label>
              <div className="dq__two">
                <Num label="군 수" unit="군" value={pd.groups} disabled={readOnly} onChange={(groups) => setPd({ ...pd, groups })} />
                <Num label="군당 동물" unit="마리" value={pd.perGroup} disabled={readOnly} onChange={(perGroup) => setPd({ ...pd, perGroup })} />
              </div>
            </>
          )}
          {kind === "pk" && (
            <>
              <label className="fld"><span className="fld__lab">동물종</span><input className="inp" list="dq-sp" value={pk.species} placeholder="기관 기준" maxLength={60} disabled={readOnly} onChange={(e) => setPk({ ...pk, species: e.target.value.trimStart() })} /></label>
              <div className="dq__two">
                <Num label="군 수" unit="군" value={pk.groups} disabled={readOnly} onChange={(groups) => setPk({ ...pk, groups })} />
                <Num label="군당 동물" unit="마리" value={pk.perGroup} disabled={readOnly} onChange={(perGroup) => setPk({ ...pk, perGroup })} />
              </div>
              <label className="fld"><span className="fld__lab">채혈 방식</span><select className="sel" value={pk.collect} disabled={readOnly} onChange={(e) => setPk({ ...pk, collect: e.target.value as PkCollect | "" })}><option value="">기관 기준</option>{PK_COLLECT.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
              {pk.collect === "sparse" && <Num label="시점마다 채혈하는 동물 (군당)" unit="마리" value={pk.perPoint} disabled={readOnly} onChange={(perPoint) => setPk({ ...pk, perPoint })} />}
              <Pick label="채혈 시점" list={PK_TIMES} on={pk.times} disabled={readOnly} onChange={(times) => setPk({ ...pk, times: PK_TIMES.filter((x) => times.includes(x)) })} />
              <Pick label="검체" list={PK_MATRIX} on={pk.matrix} disabled={readOnly} onChange={(matrix) => setPk({ ...pk, matrix })} />
              <label className="fld"><span className="fld__lab">GLP 여부</span><select className="sel" value={pk.glp} disabled={readOnly} onChange={(e) => setPk({ ...pk, glp: e.target.value })}><option value="">기관 기준</option><option>GLP</option><option>Non-GLP</option></select></label>
            </>
          )}
          {kind === "other" && <Num label="검체 수" unit="개" value={samples} disabled={readOnly} onChange={setSamples} />}
          {kind === "tox" && <>
          <label className="fld"><span className="fld__lab">동물종</span><input className="inp" list="dq-sp" value={common.species} placeholder="기관 기준" maxLength={60} disabled={readOnly} onChange={(e) => setCommon({ ...common, species: e.target.value.trimStart() })} /></label>
          <label className="fld"><span className="fld__lab">투여 경로</span><input className="inp" list="dq-rt" value={common.route} placeholder="기관 기준" maxLength={60} disabled={readOnly} onChange={(e) => setCommon({ ...common, route: e.target.value.trimStart() })} /></label>
          <label className="fld"><span className="fld__lab">GLP 여부</span><select className="sel" value={common.glp} disabled={readOnly} onChange={(e) => setCommon({ ...common, glp: e.target.value })}><option value="">기관 기준</option><option>GLP</option><option>Non-GLP</option></select></label>
          </>}
          <datalist id="dq-sp">{species.map((x) => <option key={x} value={x} />)}</datalist>
          <datalist id="dq-rt">{routes.map((x) => <option key={x} value={x} />)}</datalist>
          {tests.length > 0 && (
            <ul className="qc__lines dq__picked">{tests.map((t) => (
              <li key={t.uid}><div><b>{t.title}</b>{kindSummary(t) && <small>{kindSummary(t)}</small>}</div><span className="tnum">{priceMissing(t) ? "금액 없음" : rateGaps(t).length ? "단가 없음" : `${n(testLines(t).total)}원`}</span></li>
            ))}</ul>
          )}
          <dl>
            <dt>고른 시험</dt><dd className="tnum">{total}건</dd>
            {none > 0 && <><dt>금액 확인 필요</dt><dd className="tnum">{none}건</dd></>}
            <dt className="qc__tot">시험 금액</dt><dd className="qc__tot tnum">{n(sum)}원</dd>
          </dl>
          {err && <p role="alert" className="qc__err">{err}</p>}
          <button type="button" className="b1" disabled={readOnly || busy || !total || !client.trim()} onClick={() => void create()}>{busy ? "만드는 중…" : "초안 만들기"}</button>
          <Link className="b2" href="/cro/docs">견적서 목록으로</Link>
        </aside>
      </div>
    </div>
  );
}

/** 갈래별 표 머리(시험, 표준 조건)와 오른쪽 칸 제목 */
const HEAD: Record<Kind, [string, string, string]> = {
  tox: ["시험", "기준 조건", "시험 조건"], pd: ["질환 모델", "표준 군 구성", "군 구성"], pk: ["시험", "표준 채혈 설계", "채혈 설계"], other: ["분석", "표준 구성", "검체"],
};
/** 표준 조건 한 줄: 독성은 동물종·경로, 효력은 군, 약동학은 채혈, 개별 분석은 검체 */
function stdText(k: Kind, c: CatalogRow, t: DocTest): string {
  const sp = c.species[0]?.startsWith("in vitro") ? "" : c.species[0];
  if (k === "tox") return [sp, t.cond.route, c.glp === "both" ? "GLP·Non-GLP" : c.glp].filter((x) => x && !x.startsWith("해당 없음")).join(" · ");
  return [sp, kindSummary(t)].filter(Boolean).join(" · ") || "표준 설계 없음";
}
function Num({ label, unit, value, disabled, onChange }: { label: string; unit: string; value: number; disabled: boolean; onChange: (v: number) => void }) {
  return <label className="fld"><span className="fld__lab">{label}</span><span className="numin"><input type="text" inputMode="numeric" value={value || ""} placeholder="기관 기준" disabled={disabled} onChange={(e) => onChange(Number(e.target.value.replace(/[^\d]/g, "").slice(0, 5)) || 0)} /><span>{unit}</span></span></label>;
}
function Pick({ label, list, on, disabled, onChange }: { label: string; list: string[]; on: string[]; disabled: boolean; onChange: (v: string[]) => void }) {
  return (
    <fieldset className="fld dq__pick"><legend className="fld__lab">{label} <span className="qc__muted tnum">{on.length ? `${on.length}개` : "기관 기준"}</span></legend>
      <div className="chips">{list.map((x) => <button key={x} type="button" className="chip" aria-pressed={on.includes(x)} disabled={disabled} onClick={() => onChange(on.includes(x) ? on.filter((y) => y !== x) : [...on, x])}>{x}</button>)}</div>
    </fieldset>
  );
}
