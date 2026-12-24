"use client";

import { useState } from "react";
import { ArrowsClockwise } from "@phosphor-icons/react";
import type { RecordSummary } from "@/lib/quote-records-db";

type Props = {
  summary: RecordSummary;
  readOnly: boolean;
  busy: boolean;
  /** 다시 센 뒤 한 줄 결과 ("새 초안 2개를 찾았어요") */
  note: string;
  onRefresh: () => void;
  onRemove: (id: string | "all") => void;
  /** AI 기억 쓰기 (0060). null 이면 스위치를 숨긴다 */
  memory?: boolean | null;
  onMemory?: (on: boolean) => void;
};

const SHOW = 5;
const ymd = (d: string | null) => (d ? d.replace(/-/g, ".") : "날짜 모름");

/**
 * 견적 이력 (0058). 규칙 초안은 이 기록을 셀 때마다 다시 만든다.
 * 올린 과거 견적서는 기록(시험 구성·조건·더한 항목)으로만 남고 원본 파일은 남지 않는다.
 * 단추에서 보낸 견적서는 따로 올리지 않아도 함께 센다.
 */
export function BlueprintHistory({ summary, readOnly, busy, note, onRefresh, onRemove, memory = null, onMemory }: Props) {
  const [all, setAll] = useState(false);
  const list = all ? summary.upload : summary.upload.slice(0, SHOW);
  const total = summary.upload.length + summary.danchu;

  return (
    <section className="qbp__hist" aria-labelledby="qbp-hist-h">
      <div className="qbp__histhead">
        <div>
          <h2 id="qbp-hist-h" className="qsty__h2">견적 이력</h2>
          <p className="qed__muted">규칙 초안은 이 기록을 세어 만들어요. 견적서가 쌓일수록 다시 세면 초안이 더 정확해져요.</p>
        </div>
        {!readOnly && (
          <button type="button" className="b2 bsm" disabled={busy || total === 0} onClick={onRefresh}>
            <ArrowsClockwise size={14} aria-hidden="true" /> 다시 세기
          </button>
        )}
      </div>

      <div className="qbp__histn">
        <p><span>올린 과거 견적서</span><strong>{summary.upload.length}건</strong></p>
        <p><span>단추에서 보낸 견적서</span><strong>{summary.danchu}건</strong></p>
      </div>
      {note && <p className="qbp__histnote" aria-live="polite">{note}</p>}

      {memory !== null && (
        <div className="qbp__mem">
          <label className="qbp__sw">
            <input type="checkbox" role="switch" checked={memory} disabled={readOnly || busy || !onMemory} onChange={() => onMemory?.(!memory)} />
            <span>AI 기억 쓰기</span>
          </label>
          <p className="qed__muted">켜 두면 견적서 시험 카드와 견적 에이전트가 비슷한 지난 견적을 함께 보여 줘요. 우리 기관 견적 기록만 써요. 다른 기관이나 단추 전체 AI 학습에는 쓰지 않아요.</p>
        </div>
      )}

      {summary.upload.length > 0 && (
        <ul className="qbp__recs" aria-label="올린 과거 견적서 기록">
          {list.map((r) => (
            <li key={r.id}>
              <span className="qbp__rname">{r.label}</span>
              <span className="qbp__rmeta">{ymd(r.quotedOn)} · 시험 {r.tests}개</span>
              {!readOnly && <button type="button" className="btxt" disabled={busy} onClick={() => onRemove(r.id)} aria-label={`${r.label} 기록 지우기`}>지우기</button>}
            </li>
          ))}
        </ul>
      )}
      {(summary.upload.length > SHOW || (!readOnly && summary.upload.length > 1)) && (
        <div className="qbp__histact">
          {summary.upload.length > SHOW && <button type="button" className="btxt" onClick={() => setAll((v) => !v)}>{all ? "접기" : `${summary.upload.length}건 모두 보기`}</button>}
          {!readOnly && summary.upload.length > 1 && <button type="button" className="btxt" disabled={busy} onClick={() => onRemove("all")}>올린 기록 모두 지우기</button>}
        </div>
      )}

      <p className="fld__help">기록에는 시험 구성과 조건, 더한 항목과 금액만 남아요. 원본 파일은 남기지 않고, 의뢰사 이름은 가려요. 같은 조합이 3건 이상이고 60% 이상이면 초안이 돼요.</p>
    </section>
  );
}
