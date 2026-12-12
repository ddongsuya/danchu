"use client";

import { useRef, useState } from "react";
import { FileArrowUp, X } from "@phosphor-icons/react";
import type { BpRule } from "@/lib/blueprint";
import { SAMPLE_DRAFTS } from "@/lib/blueprint-import-sample";

type Props = {
  /** 검토 화면: 파일을 보내지 않고 예시 초안을 바로 보여 준다 */
  local?: boolean;
  onDrafts: (drafts: BpRule[]) => void;
  onCancel: () => void;
};

const MAX_FILES = 20;
const MAX_BYTES = 20 * 1024 * 1024;
const OK_EXT = /\.(xlsx|xls|pdf)$/i;
const size = (b: number) => (b >= 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)}MB` : `${Math.max(1, Math.round(b / 1024))}KB`);

/**
 * 과거 견적서로 규칙 초안 만들기 (견적 설계도 3단계).
 * 이번 단계는 파일을 고르는 화면까지다. 파일을 읽어 초안을 만드는 일은 다음 단계에서 에이전트가 하고,
 * 그전까지는 검토 화면(local)에서만 예시 초안이 나온다. 파일은 보내지도 보관하지도 않는다.
 */
export function BlueprintImport({ local = false, onDrafts, onCancel }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [err, setErr] = useState("");
  const [over, setOver] = useState(false);

  const add = (list: FileList | null) => {
    if (!list) return;
    const picked = [...list];
    const ok = picked.filter((f) => OK_EXT.test(f.name) && f.size <= MAX_BYTES);
    const names = new Set(files.map((f) => f.name));
    const next = [...files, ...ok.filter((f) => !names.has(f.name))].slice(0, MAX_FILES);
    setFiles(next);
    if (ok.length < picked.length) setErr("엑셀(xlsx, xls)이나 PDF 파일만, 한 파일에 20MB까지 올릴 수 있어요.");
    else if (files.length + ok.length > MAX_FILES) setErr(`한 번에 ${MAX_FILES}개까지 올릴 수 있어요.`);
    else setErr("");
  };

  const start = () => {
    if (!files.length) return setErr("견적서를 하나 이상 골라 주세요.");
    if (!local) return setErr("아직 준비 중이에요.");
    onDrafts(SAMPLE_DRAFTS);
  };

  return (
    <section className="qbp__import" aria-labelledby="qbp-import-h">
      <div>
        <h2 id="qbp-import-h" className="qsty__h2">과거 견적서로 만들기</h2>
        <p className="qed__muted">우리 기관이 보낸 견적서를 올리면, 자주 함께 넣은 평가항목과 비용을 규칙 초안으로 정리해요. 초안은 확인하기 전까지 견적서에 쓰이지 않아요.</p>
      </div>

      <label
        className={`qbp__drop${over ? " is-over" : ""}`}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); add(e.dataTransfer.files); }}
      >
        <FileArrowUp size={28} aria-hidden="true" />
        <span className="qbp__dropt">견적서 파일 고르기</span>
        <span className="qbp__droph">엑셀(xlsx, xls)이나 PDF. 여러 개를 한 번에 골라도 돼요.</span>
        <input ref={input} type="file" multiple accept=".xlsx,.xls,.pdf" className="sr-only" onChange={(e) => { add(e.target.files); e.target.value = ""; }} />
      </label>

      {files.length > 0 && (
        <ul className="qbp__files" aria-label="고른 견적서">
          {files.map((f) => (
            <li key={f.name}>
              <span className="qbp__fname">{f.name}</span>
              <span className="qbp__fsize">{size(f.size)}</span>
              <button type="button" className="qed__x" aria-label={`${f.name} 빼기`} onClick={() => setFiles((xs) => xs.filter((x) => x !== f))}><X size={14} /></button>
            </li>
          ))}
        </ul>
      )}

      {err && <p className="fld__err" role="alert">{err}</p>}
      {local && <p className="fld__help">검토 화면이라 올린 파일과 관계없이 예시 초안이 나와요. 파일은 어디에도 보내지 않아요.</p>}

      <div className="qbp__formact">
        <button type="button" className="b2" onClick={onCancel}>취소</button>
        <button type="button" className="b1" onClick={start}>초안 만들기{files.length ? ` (${files.length}건)` : ""}</button>
      </div>
    </section>
  );
}
