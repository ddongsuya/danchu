"use client";

/**
 * 시험 표준 · 개별 분석 (0061, 2026-12-06 시안 "분석별 세부 설정").
 * 왼쪽 분석 목록, 가운데 한 단계씩, 오른쪽은 이 분석이 견적서에 내는 항목(넣은 단가가 바로 채워진다).
 * 마지막 "계산 확인"은 견적서에서 쓰는 고르기 칸(AnaPickQ)을 그대로 써서 예시 수량으로 금액을 본다.
 */
import Link from "next/link";
import { useMemo, useState } from "react";
import {
  ANALYSES, ANALYSIS_KEYS, HISTO_ANIMALS, QC_CYCLES, REPORTS, VAL_RUNS, anaSlots, areaItems, emptySheet, firstPick, fixedOf, organCount, organList, stainsOf, valItems,
  type AnaPick, type AnaSheet, type Sex,
} from "@/lib/analysis";
import { AnaPickQ } from "@/components/cro/quote/AnaPick";
import { useToast } from "@/components/ui/Toast";
import { useLeaveGuard } from "@/components/cro/leave-guard";

export type NowPrice = { key: string; line: string | null; item: string; price: number; perSample: boolean };
const won = (v: number) => v.toLocaleString("ko-KR");
const digits = (s: string, max = 11) => s.replace(/[^\d]/g, "").slice(0, max);
const flip = (xs: string[], v: string) => (xs.includes(v) ? xs.filter((x) => x !== v) : [...xs, v]);

type Step = "items" | "animal" | "stain" | "cost" | "val" | "valprice" | "run" | "basis" | "fixed" | "qc" | "report" | "check";
const STEP: Record<Step, string> = { items: "항목과 단가", animal: "동물·장기 목록", stain: "염색", cost: "제작·판독", val: "평가 항목", valprice: "validation 금액", run: "샘플 분석", basis: "계산 기준", fixed: "고정비", qc: "QC", report: "보고서", check: "계산 확인" };
function stepsOf(key: string): Step[] {
  const sp = ANALYSES[key];
  if (sp.histo) return ["animal", "stain", "cost", "fixed", "report", "check"];
  if (sp.val) return ["val", "valprice", "run", "fixed", "qc", "report", "check"];
  return ["items", ...(sp.basis.length ? ["basis" as const] : []), "fixed", ...(sp.qc ? ["qc" as const] : []), "report", "check"];
}
/** 견적서 항목을 누르면 가는 단계 */
function stepOf(key: string, id: string): Step {
  const z = id.slice(0, id.indexOf("|"));
  if (z === "fixed" || z === "report" || z === "run") return z;
  if (z === "qc" || z === "stain") return z;
  if (z === "histo") return "cost";
  return z === "val" || z === "pre" || z === "main" ? "valprice" : "items";
}

export function AnalysisView({ initial, now, readOnly = false }: { initial: Record<string, AnaSheet>; now: NowPrice[]; readOnly?: boolean }) {
  // 시험 표준에 검체당 금액이 있는 조제물 항목은 그 금액으로 시작한다
  const start = (k: string): AnaSheet => {
    const s = initial[k] ?? emptySheet(k), price = { ...s.price };
    for (const x of now) if (x.key === k && x.perSample && x.line?.startsWith("run|") && price[x.line] == null) price[x.line] = x.price;
    return { ...s, price };
  };
  const [base, setBase] = useState<Record<string, AnaSheet>>(() => Object.fromEntries(ANALYSIS_KEYS.map((k) => [k, start(k)])));
  const [all, setAll] = useState(base);
  const [key, setKey] = useState(ANALYSIS_KEYS[0]);
  const [step, setStep] = useState<Step>(stepsOf(ANALYSIS_KEYS[0])[0]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [trial, setTrial] = useState<{ n: number; pick: AnaPick | null }>({ n: 0, pick: null });
  const toast = useToast();
  const isDirty = (k: string) => JSON.stringify(all[k]) !== JSON.stringify(base[k]);
  const dirty = isDirty(key);
  useLeaveGuard({ dirty: ANALYSIS_KEYS.some(isDirty), what: "개별 분석", manual: true });

  const s = all[key], steps = stepsOf(key), at = steps.indexOf(step);
  const put = (p: Partial<AnaSheet>) => { setAll((x) => ({ ...x, [key]: { ...x[key], ...p } })); setErr(""); };
  const slots = useMemo(() => anaSlots(key, s), [key, s]);
  const go = (k: string) => { setKey(k); setStep(stepsOf(k)[0]); setTrial({ n: 0, pick: null }); setOpen(true); setErr(""); };
  const set1 = (id: string, v: string) => { const price = { ...s.price }; if (v) price[id] = Number(v); else delete price[id]; put({ price }); };

  const save = async () => {
    setBusy(true); setErr("");
    const r = await fetch("/api/cro/std-sheets", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: "analysis", key, data: s }) }).catch(() => null);
    const d = (await r?.json().catch(() => null)) as { data?: AnaSheet; error?: string } | null;
    setBusy(false);
    if (!r?.ok || !d?.data) { setErr(d?.error ?? "연결이 끊겨 저장하지 못했어요. 다시 저장해 주세요."); return; }
    const got = d.data;
    setBase((x) => ({ ...x, [key]: got }));
    setAll((x) => ({ ...x, [key]: got }));
    toast(`${key} 단가를 저장했어요`);
  };

  const ctx: Ctx = { k: key, s, put, set1, readOnly };
  const filled = (id: string) => s.price[id] != null || s.free.includes(id);
  // 오른쪽 목록: 여러 항목이 든 영역은 "n/m개", 나머지는 단가
  const side = [...new Set(slots.map((x) => x.group))].flatMap((g) => {
    const xs = slots.filter((x) => x.group === g), many = xs.filter((x) => !x.id.endsWith("|패널"));
    const group = !["고정비", "보고서", "QC", "제작·판독", "validation", "시험 중 조제물분석", "샘플 분석"].includes(g);
    if (!group) return xs.map((x) => ({ name: x.label, unit: x.unit, ids: [x.id] }));
    return [{ name: g, unit: many[0]?.unit ?? "", ids: many.map((x) => x.id) }, ...xs.filter((x) => x.id.endsWith("|패널")).map((x) => ({ name: x.label, unit: x.unit, ids: [x.id] }))].filter((x) => x.ids.length);
  });
  const done = side.filter((x) => x.ids.every(filled)).length;
  const had = now.filter((x) => x.key === key);

  return (
    <div className="pb ss" data-open={open ? "1" : undefined}>
      <header className="pb__head"><Link className="ss__crumb" href="/cro/catalog">시험 표준</Link><h1>개별 분석</h1></header>
      <div className="pb__two ss__two">
        <nav className="pb__list" aria-label="분석">
          {ANALYSIS_KEYS.map((k) => (
            <button key={k} type="button" className="pb__li" aria-current={k === key ? "true" : undefined} onClick={() => go(k)}>
              <span>{k}</span><span className="pb__mut">{isDirty(k) ? "저장 전" : Object.keys(all[k].price).length ? `단가 ${Object.keys(all[k].price).length}개` : ""}</span>
            </button>
          ))}
        </nav>

        <section className="pb__sheet" aria-labelledby="an-h">
          <button type="button" className="btxt pb__back" onClick={() => setOpen(false)}>분석 목록</button>
          <h2 id="an-h" className="ss__h">{key}</h2>
          <div className="ss__cols">
            <div className="ss__main">
              <div className="ss__steps" role="tablist" aria-label="설정 단계">{steps.map((x) => <button key={x} type="button" role="tab" aria-selected={x === step} onClick={() => setStep(x)}>{x === "run" && ANALYSES[key].val === "f" ? "시험 중 분석" : STEP[x]}</button>)}</div>
              <div className="ss__body" role="tabpanel" key={`${key}-${step}`}>
                {step === "items" && <Items c={ctx} />}
                {step === "animal" && <Organs c={ctx} />}
                {step === "stain" && <PriceRows c={ctx} zone="stain" names={stainsOf(s)} unit={s.make === "organ" ? "장기당" : "슬라이드당"} head="염색" own="stain" addLabel="염색" />}
                {step === "cost" && <Histo c={ctx} />}
                {step === "val" && <ValItems c={ctx} />}
                {step === "valprice" && <ValPrice c={ctx} />}
                {step === "run" && <PriceRows c={ctx} zone="run" names={VAL_RUNS[ANALYSES[key].val!].map(([x]) => x)} unit={(x) => VAL_RUNS[ANALYSES[key].val!].find(([y]) => y === x)![1]} head="항목" />}
                {step === "basis" && <Basis c={ctx} />}
                {step === "fixed" && <PriceRows c={ctx} zone="fixed" names={fixedOf(key, s)} unit="1식" head="한 번 드는 비용" own="fixed" addLabel="비용" free />}
                {step === "qc" && <Qc c={ctx} />}
                {step === "report" && <PriceRows c={ctx} zone="report" names={REPORTS} unit="1부" head="보고서" free />}
                {step === "check" && (() => {
                  const pick = trial.pick ?? firstPick(key, s, "");
                  return <AnaPickQ use={{ key, use: true, sheet: s, pick }} n={trial.n} uid="trial" readOnly={false} onChange={(u, n) => { setTrial({ n, pick: u.pick }); if (!readOnly && u.sheet !== s) put(u.sheet); }} />;
                })()}
              </div>
            </div>
            <aside className="ss__side" aria-labelledby="an-side">
              <h3 id="an-side">견적서 항목 <span>{side.length}개</span></h3>
              <p className="pb__mut tnum">입력 {done}개, 미입력 {side.length - done}개</p>
              <ul>
                {side.map((x) => {
                  const k = x.ids.filter(filled).length, one = x.ids.length === 1 ? x.ids[0] : null;
                  return (
                    <li key={x.name}>
                      <button type="button" onClick={() => setStep(stepOf(key, x.ids[0]))}>{x.name}<small>{x.unit}</small></button>
                      <span className="tnum" data-off={k ? undefined : "1"}>{one ? (s.free.includes(one) ? "무료" : s.price[one] != null ? `${won(s.price[one])}원` : "미입력") : `${k}/${x.ids.length}개`}</span>
                    </li>
                  );
                })}
              </ul>
              {had.length > 0 && <p className="pb__mut tnum ss__had">지금 시험 표준 금액<br />{had.map((x) => `${x.item} ${won(x.price)}원(${x.perSample ? "검체당" : "1식"})`).join(", ")}</p>}
            </aside>
          </div>
          {err && <p className="fld__err" role="alert">{err}</p>}
          <div className="pb__foot ss__foot">
            <span>
              <button type="button" className="b2" disabled={at <= 0} onClick={() => setStep(steps[at - 1])}>이전</button>
              <button type="button" className="b2" disabled={at >= steps.length - 1} onClick={() => setStep(steps[at + 1])}>다음</button>
            </span>
            <button type="button" className="b1 pb__save" disabled={readOnly || busy || !dirty} onClick={() => void save()}>{busy ? "저장 중…" : "저장"}</button>
          </div>
        </section>
      </div>
    </div>
  );
}

type Ctx = { k: string; s: AnaSheet; put: (p: Partial<AnaSheet>) => void; set1: (id: string, v: string) => void; readOnly: boolean };

function Price({ c, id, label }: { c: Ctx; id: string; label: string }) {
  const v = c.s.price[id];
  return <span className="ss__pr"><input className="inp tnum" inputMode="numeric" aria-label={`${label} 단가`} value={v == null ? "" : won(v)} placeholder="금액" disabled={c.readOnly || c.s.free.includes(id)} onChange={(e) => c.set1(id, digits(e.target.value))} /><span>원</span></span>;
}
function Free({ c, id, label }: { c: Ctx; id: string; label: string }) {
  return <label className="ss__ck"><input type="checkbox" checked={c.s.free.includes(id)} disabled={c.readOnly} aria-label={`${label} 무료`} onChange={() => c.put({ free: flip(c.s.free, id) })} />무료</label>;
}
/** 이름 추가 한 칸. 이미 있는 이름은 넣지 않는다 */
function AddName({ c, zone, have, label, after }: { c: Ctx; zone: string; have: string[]; label: string; after?: (v: string) => Partial<AnaSheet> }) {
  const [v, setV] = useState("");
  const name = v.trim().replaceAll("|", "/").slice(0, 60);
  const add = () => { if (!name || have.includes(name)) return; c.put({ own: { ...c.s.own, [zone]: [...(c.s.own[zone] ?? []), name] }, ...after?.(name) }); setV(""); };
  return (
    <div className="ss__add">
      <input className="inp" aria-label={`${label} 이름`} placeholder={`${label} 이름`} maxLength={60} value={v} disabled={c.readOnly} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); add(); } }} />
      <button type="button" className="b2" disabled={c.readOnly || !name || have.includes(name)} onClick={add}>{label} 추가</button>
    </div>
  );
}
function Drop({ c, zone, name }: { c: Ctx; zone: string; name: string }) {
  if (!(c.s.own[zone] ?? []).includes(name)) return null;
  return <button type="button" className="btxt" disabled={c.readOnly} aria-label={`${name} 지우기`} onClick={() => { const prefix = zone === "val" ? ["pre", "main"] : [zone]; const price = { ...c.s.price }; for (const z of prefix) delete price[`${z}|${name}`]; c.put({ price, own: { ...c.s.own, [zone]: c.s.own[zone].filter((x) => x !== name) }, pre: c.s.pre.filter((x) => x !== name || zone !== "val"), main: c.s.main.filter((x) => x !== name || zone !== "val") }); }}>지우기</button>;
}

/** 하는 항목 · 이름 · 단위 · 단가 (· 무료) 표 */
function PriceRows({ c, zone, names, unit, head, own, addLabel, free }: { c: Ctx; zone: string; names: string[]; unit: string | ((x: string) => string); head: string; own?: string; addLabel?: string; free?: boolean }) {
  return (
    <>
      {names.length > 0 ? (
        <div className="ss__scroll" tabIndex={0} role="group" aria-label={head}>
          <table className="pb__table ss__t">
            <thead><tr><th scope="col">{head}</th><th scope="col" className="ss__u">단위</th><th scope="col" className="r">단가</th>{free && <th scope="col"><span className="sr-only">무료</span></th>}</tr></thead>
            <tbody>{names.map((x) => {
              const id = `${zone}|${x}`, off = c.s.off.includes(id);
              return (
                <tr key={x} data-off={off ? "1" : undefined}>
                  <td><label className="ss__ck"><input type="checkbox" checked={!off} disabled={c.readOnly} onChange={() => c.put({ off: flip(c.s.off, id) })} />{x}</label>{own && <Drop c={c} zone={own} name={x} />}</td>
                  <td className="ss__u">{typeof unit === "string" ? unit : unit(x)}</td>
                  <td className="r">{!off && <Price c={c} id={id} label={x} />}</td>
                  {free && <td>{!off && <Free c={c} id={id} label={x} />}</td>}
                </tr>
              );
            })}</tbody>
          </table>
        </div>
      ) : <p className="pb__mut">정한 비용이 없어요.</p>}
      {own && <AddName c={c} zone={own} have={names} label={addLabel ?? "항목"} />}
    </>
  );
}

function Items({ c }: { c: Ctx }) {
  const sp = ANALYSES[c.k], [i, setI] = useState(0), area = sp.areas[i][0], names = areaItems(c.k, c.s, area);
  const on = (a: string) => areaItems(c.k, c.s, a).filter((x) => !c.s.off.includes(`${a}|${x}`)).length;
  const plate = c.s.basis["계산 기준"] === "플레이트(런)당";
  return (
    <>
      {sp.areas.length > 1 && <div className="chips ss__areas" role="group" aria-label="영역">{sp.areas.map(([a], j) => <button key={a} type="button" className="chip" aria-pressed={i === j} onClick={() => setI(j)}>{a} <span className="tnum">{on(a)}개</span></button>)}</div>}
      <PriceRows key={area} c={c} zone={area} names={names} unit={plate ? "플레이트당" : sp.unit} head="항목" own={area} />
      {sp.panel && <div className="ss__panel"><span>{area} 패널 <small>{plate ? "플레이트당" : "샘플당"}</small></span><Price c={c} id={`${area}|패널`} label={`${area} 패널`} /></div>}
    </>
  );
}

function Choice<T extends string>({ label, value, opts, disabled, on }: { label: string; value: T; opts: [T, string][]; disabled: boolean; on: (v: T) => void }) {
  return (
    <fieldset className="ss__f"><legend>{label}</legend>
      <div className="chips">{opts.map(([v, l]) => <button key={v} type="button" className="chip" aria-pressed={value === v} disabled={disabled} onClick={() => on(v)}>{l}</button>)}</div>
    </fieldset>
  );
}
function Count({ id, label, value, unit, disabled, on }: { id: string; label: string; value: number | null; unit: string; disabled: boolean; on: (v: number | null) => void }) {
  return <label className="fld ss__count" htmlFor={id}><span className="fld__lab">{label}</span><span className="ss__pr"><input id={id} className="inp tnum" inputMode="numeric" value={value ?? ""} disabled={disabled} onChange={(e) => { const v = digits(e.target.value, 5); on(v ? Number(v) : null); }} /><span>{unit}</span></span></label>;
}

function Basis({ c }: { c: Ctx }) {
  return (
    <>
      {ANALYSES[c.k].basis.map(([k, opts]) => <Choice key={k} label={k} value={c.s.basis[k]} opts={opts.map((o) => [o, o])} disabled={c.readOnly} on={(v) => c.put({ basis: { ...c.s.basis, [k]: v } })} />)}
      {c.s.basis["계산 기준"] === "플레이트(런)당" && <Count id="an-cap" label="한 플레이트(런)에 올리는 검체 수" value={c.s.cap} unit="개" disabled={c.readOnly} on={(cap) => c.put({ cap })} />}
    </>
  );
}
function Qc({ c }: { c: Ctx }) {
  return (
    <>
      <div className="ss__panel"><span>QC <small>1회</small></span><Price c={c} id="qc|QC" label="QC" /></div>
      <Choice label="주기" value={c.s.qcCycle} opts={QC_CYCLES.map((x) => [x, x])} disabled={c.readOnly} on={(qcCycle) => c.put({ qcCycle })} />
      <Count id="an-qc" label="QC 비용을 받지 않는 검체 수" value={c.s.qcFree} unit="개 이상" disabled={c.readOnly} on={(qcFree) => c.put({ qcFree })} />
    </>
  );
}
function Histo({ c }: { c: Ctx }) {
  const mk = c.s.make === "organ" ? "장기당" : "슬라이드당";
  return (
    <>
      <Choice label="슬라이드 제작 비용 기준" value={c.s.make} opts={[["organ", "장기당"], ["slide", "슬라이드(블록)당"]]} disabled={c.readOnly} on={(make) => c.put({ make })} />
      {c.s.make === "slide" && <Count id="an-slide" label="한 슬라이드에 올리는 장기 수" value={c.s.perSlide} unit="개" disabled={c.readOnly} on={(perSlide) => c.put({ perSlide })} />}
      <Choice label="판독 비용 기준" value={c.s.read} opts={[["organ", "장기당"], ["animal", "마리당"]]} disabled={c.readOnly} on={(read) => c.put({ read })} />
      <div className="ss__panel"><span>슬라이드 제작 <small>{mk}</small></span><Price c={c} id="histo|make" label="슬라이드 제작" /></div>
      <div className="ss__panel"><span>판독 <small>{c.s.read === "organ" ? "장기당" : "마리당"}</small></span><Price c={c} id="histo|read" label="판독" /></div>
      <div className="ss__panel"><span>특수염색 추가 <small>{mk}, 염색 단가를 따로 정하지 않은 염색</small></span><Price c={c} id="histo|special" label="특수염색 추가" /></div>
    </>
  );
}
function Organs({ c }: { c: Ctx }) {
  const a = c.s.animal, M = organList(c.s, a, "M"), F = organList(c.s, a, "F"), rows = [...new Set([...M, ...F])];
  const cell = (o: string, sex: Sex, list: string[]) => {
    const k = `${a}|${sex}`, off = c.s.organsOff[k] ?? [];
    return list.includes(o) ? <input type="checkbox" checked={!off.includes(o)} disabled={c.readOnly} aria-label={`${o} ${sex === "M" ? "수컷" : "암컷"}`} onChange={() => c.put({ organsOff: { ...c.s.organsOff, [k]: flip(off, o) } })} /> : null;
  };
  return (
    <>
      <div className="ss__animal">
        <label className="fld"><span className="fld__lab">동물</span><select className="sel" value={a} disabled={c.readOnly} onChange={(e) => c.put({ animal: e.target.value })}>{HISTO_ANIMALS.map((x) => <option key={x}>{x}</option>)}</select></label>
        <p className="tnum">기본 장기 수 <b>수컷 {organCount(c.s, "M")}개</b>, <b>암컷 {organCount(c.s, "F")}개</b></p>
      </div>
      <div className="ss__scroll" tabIndex={0} role="group" aria-label="장기 목록">
        <table className="pb__table ss__t">
          <thead><tr><th scope="col">장기</th><th scope="col">수컷</th><th scope="col">암컷</th></tr></thead>
          <tbody>{rows.map((o) => <tr key={o}><td>{o} <Drop c={c} zone="organ" name={o} /></td><td>{cell(o, "M", M)}</td><td>{cell(o, "F", F)}</td></tr>)}</tbody>
        </table>
      </div>
      <AddName c={c} zone="organ" have={rows} label="장기" />
    </>
  );
}
function ValItems({ c }: { c: Ctx }) {
  const names = valItems(c.k, c.s);
  const box = (x: string, k: "pre" | "main", l: string) => <input type="checkbox" checked={c.s[k].includes(x)} disabled={c.readOnly} aria-label={`${x} ${l}`} onChange={() => c.put({ [k]: flip(c.s[k], x) })} />;
  return (
    <>
      <div className="ss__scroll" tabIndex={0} role="group" aria-label="평가 항목">
        <table className="pb__table ss__t">
          <thead><tr><th scope="col">평가 항목</th><th scope="col">예비시험 {c.s.pre.length}개</th><th scope="col">본시험 {c.s.main.length}개</th></tr></thead>
          <tbody>{names.map((x) => <tr key={x}><td>{x} <Drop c={c} zone="val" name={x} /></td><td>{box(x, "pre", "예비시험")}</td><td>{box(x, "main", "본시험")}</td></tr>)}</tbody>
        </table>
      </div>
      <AddName c={c} zone="val" have={names} label="평가 항목" after={(v) => ({ main: [...c.s.main, v] })} />
    </>
  );
}
function ValPrice({ c }: { c: Ctx }) {
  return (
    <>
      <Choice label="금액 방식" value={c.s.split ? "each" : "one"} opts={[["one", "예비시험, 본시험 한 금액씩"], ["each", "평가 항목마다 금액"]]} disabled={c.readOnly} on={(v) => c.put({ split: v === "each" })} />
      {!c.s.split ? (
        <>
          <div className="ss__panel"><span>예비시험 <small>평가 항목 {c.s.pre.length}개</small></span><Price c={c} id="val|pre" label="예비시험" /></div>
          <div className="ss__panel"><span>본시험 <small>평가 항목 {c.s.main.length}개</small></span><Price c={c} id="val|main" label="본시험" /></div>
        </>
      ) : (
        <div className="ss__scroll" tabIndex={0} role="group" aria-label="평가 항목 금액">
          <table className="pb__table ss__t">
            <thead><tr><th scope="col">평가 항목</th><th scope="col" className="r">예비시험</th><th scope="col" className="r">본시험</th></tr></thead>
            <tbody>{valItems(c.k, c.s).filter((x) => c.s.pre.includes(x) || c.s.main.includes(x)).map((x) => <tr key={x}><td>{x}</td><td className="r">{c.s.pre.includes(x) && <Price c={c} id={`pre|${x}`} label={`${x} 예비시험`} />}</td><td className="r">{c.s.main.includes(x) && <Price c={c} id={`main|${x}`} label={`${x} 본시험`} />}</td></tr>)}</tbody>
          </table>
        </div>
      )}
    </>
  );
}
