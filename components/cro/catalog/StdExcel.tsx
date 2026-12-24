"use client";

/**
 * 시험 표준 엑셀 (2026-12-24). 갈래마다 시트가 다른 양식을 내려받아 채워 올린다 (lib/catalog-sheet).
 * 올린 내용은 결과 화면에서 새 줄·바뀜·오류로 먼저 보이고, 저장은 따로 누른다.
 */
import { useRef, useState } from "react";
import type { CatalogItem, CatalogRow } from "@/lib/catalog";
import { readStd, stdWorkbook, type StdLine } from "@/lib/catalog-sheet";
import { workbook } from "@/lib/xlsx";
import { readXlsx } from "@/lib/xlsx-read";

export type StdUpload = { name: string; lines: StdLine[]; rows: CatalogRow[]; unknown: string[] };

export function StdExcelButtons({ rows, items, disabled, onRead }: { rows: CatalogRow[]; items: CatalogItem[]; disabled?: boolean; onRead: (up: StdUpload) => void }) {
  const file = useRef<HTMLInputElement>(null);
  const [err, setErr] = useState<string | null>(null);

  function download() {
    const book = workbook(stdWorkbook(rows, items));
    const url = URL.createObjectURL(new Blob([book as BlobPart], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "시험 표준.xlsx";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  async function pick(f: File) {
    setErr(null);
    try {
      if (f.size > 5_000_000) throw new Error("5MB 이하 엑셀 파일을 골라 주세요.");
      const bytes = new Uint8Array(await f.arrayBuffer());
      const first = await readXlsx(bytes);
      const sheets = [first.sheet];
      for (let i = 1; i < first.sheets.length; i++) sheets.push((await readXlsx(bytes, i)).sheet);
      const got = readStd(sheets.map((s, i) => ({ name: first.sheets[i], rows: s.rows })), rows, items);
      if (!got.lines.length) throw new Error("적힌 줄을 찾지 못했어요. 엑셀 양식을 내려받아 채운 파일을 골라 주세요.");
      onRead({ name: f.name, ...got });
    } catch (e) {
      setErr(e instanceof Error ? e.message : "엑셀 파일을 읽지 못했어요.");
    }
  }
  return (
    <>
      <button type="button" className="b2" onClick={download}>엑셀 양식 내려받기</button>
      <button type="button" className="b2" onClick={() => file.current?.click()} disabled={disabled}>엑셀 올리기</button>
      <input ref={file} type="file" accept=".xlsx" hidden aria-label="시험 표준 엑셀" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void pick(f); }} />
      {err && <p className="sx__err" role="alert">{err}</p>}
    </>
  );
}

const LABEL = { new: "새 줄", changed: "바뀜", same: "같음", error: "오류" } as const;
const ORDER = { error: 0, changed: 1, new: 2, same: 3 } as const;

export function StdExcelResult({ up, busy, error, onCancel, onSave }: { up: StdUpload; busy: boolean; error: string | null; onCancel: () => void; onSave: () => void }) {
  const n = (s: StdLine["status"]) => up.lines.filter((l) => l.status === s).length;
  const todo = n("new") + n("changed");
  const list = [...up.lines].sort((a, b) => ORDER[a.status] - ORDER[b.status]);
  return (
    <div className="tl sx">
      <div className="tl__head"><div><h1>엑셀 올린 결과</h1><p>{up.name}. 새 줄 {n("new")}개, 바뀜 {n("changed")}개, 같음 {n("same")}개, 오류 {n("error")}개{up.unknown.length ? `. 양식에 없는 시트 ${up.unknown.join(", ")}` : ""}</p></div></div>
      <div className="sx__wrap">
        <table className="sx__table">
          <thead><tr><th scope="col">상태</th><th scope="col">갈래</th><th scope="col">시험</th><th scope="col">바뀌는 칸</th></tr></thead>
          <tbody>
            {list.map((l) => (
              <tr key={`${l.sheet}-${l.row}`} data-err={l.status === "error" ? "1" : undefined} data-same={l.status === "same" ? "1" : undefined}>
                <td>{LABEL[l.status]}</td>
                <td>{l.sheet}</td>
                <td><b>{l.item}</b><span>{l.category}</span></td>
                <td>
                  {l.status === "error" ? <span className="sx__bad">{l.sheet} 시트 {l.row}번째 줄. {l.error}</span> : l.changes.length ? (
                    <ul>{l.changes.map(([name, before, after]) => <li key={name}><span>{name}</span> {before ? <><s>{before}</s> </> : null}<b>{after || "비움"}</b></li>)}</ul>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {error && <p className="sx__err" role="alert">{error}</p>}
      <div className="sx__foot">
        <button type="button" className="b2" onClick={onCancel} disabled={busy}>취소</button>
        <button type="button" className="b1" onClick={onSave} disabled={busy || !todo}>{busy ? "저장 중…" : `시험 표준에 ${todo}줄 저장`}</button>
      </div>
    </div>
  );
}
