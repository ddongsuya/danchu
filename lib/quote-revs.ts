/**
 * 견적서 수정본 (0056). 견적번호는 그대로 두고 판 번호(Rev.1, Rev.2 …)를 따로 붙인다.
 * 보낸 판은 잠기고, "수정본 만들기"로 지금 판을 보관한 뒤 다음 판을 고친다.
 * 이 파일은 DB 없이 계산만 한다 (lib/quote-doc-db.ts 가 읽고 쓴다).
 */
import { docTotals, testLines, type DocData, type DocHead } from "./quote-doc";

/** 견적서에 찍는 번호. 처음 판은 번호만, 수정본은 "Q-2612-003 Rev.1" */
export function docNoText(head: Pick<DocHead, "docNo" | "rev">): string {
  return head.rev ? `${head.docNo} Rev.${head.rev}` : head.docNo;
}

/** 파일 이름에 쓰는 번호. "Q-2612-003_Rev1" */
export function docNoFile(head: Pick<DocHead, "docNo" | "rev">): string {
  return head.rev ? `${head.docNo}_Rev${head.rev}` : head.docNo;
}

/** 왜 잠겼나. sent: 고객관리에 보낸 날이 적힌 판, submitted: 단추 요청에 제출해 회신이 닫힌 판 */
export type DocLock = "sent" | "submitted" | null;

export type LockInput = {
  rev: number;
  /** 지금 판을 만든 시각 (처음 판은 null) */
  revAt: string | null;
  sentAt: string | null;
  /** 보낸 날이 가리키는 판 (0056 전 행은 null 이면 처음 판) */
  sentRev: number | null;
  /** 이 견적서를 붙인 단추 회신을 제출한 시각. 회신이 닫혔을 때(비교표 공개·선정·기한 지남)만 넘긴다 */
  submittedAt: string | null;
};

/**
 * 지금 판이 잠겼나. 보낸 날이 지금 판을 가리키면 sent.
 * 제출한 회신이 닫혔고 그 제출이 지금 판을 만든 뒤였으면 submitted (수정본을 만들면 풀린다).
 */
export function revLock(a: LockInput): DocLock {
  if (a.sentAt && (a.sentRev ?? 0) >= a.rev) return "sent";
  if (a.submittedAt && (!a.revAt || Date.parse(a.submittedAt) > Date.parse(a.revAt))) return "submitted";
  return null;
}

export const LOCK_TEXT: Record<Exclude<DocLock, null>, string> = {
  sent: "보낸 견적서라 고칠 수 없어요. 수정본을 만들면 지금 판은 그대로 보관되고, 다음 판을 고칠 수 있어요.",
  submitted: "제출한 회신에 붙인 견적서라 고칠 수 없어요. 수정본을 만들어 고쳐도 의뢰자에게는 제출한 판이 그대로 보여요.",
};

/** 지난 판 목록 한 줄 */
export type RevRow = { rev: number; issuedOn: string; supply: number; sentAt: string | null; madeAt: string; revNote: string };

export type RevDiffRow = { key: string; title: string; before: number | null; after: number | null };
export type RevDiff = { before: number; after: number; rows: RevDiffRow[]; discount: { before: number; after: number } | null };

/**
 * 이전 판과 비교: 공급가액, 금액이 달라졌거나 더해지고 빠진 시험, 달라진 할인.
 * 시험은 판이 이어져도 같은 uid 를 가진다 (수정본은 지금 판을 그대로 이어 고친다).
 */
export function revDiff(prev: DocData, cur: DocData): RevDiff {
  const amount = (d: DocData) => new Map(d.tests.map((t) => [t.uid, { title: t.title, total: testLines(t, d.rules).total }]));
  const a = amount(prev);
  const b = amount(cur);
  const rows: RevDiffRow[] = [];
  for (const [k, v] of b) {
    const was = a.get(k);
    if (!was) rows.push({ key: k, title: v.title, before: null, after: v.total });
    else if (was.total !== v.total) rows.push({ key: k, title: v.title, before: was.total, after: v.total });
  }
  for (const [k, v] of a) if (!b.has(k)) rows.push({ key: k, title: v.title, before: v.total, after: null });
  const pa = docTotals(prev);
  const pb = docTotals(cur);
  return { before: pa.supply, after: pb.supply, rows, discount: pa.discount !== pb.discount ? { before: pa.discount, after: pb.discount } : null };
}
