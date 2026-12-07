import Link from "next/link";
import type { ReactNode } from "react";
import type { AdditionRequest, AdditionStatus } from "@/lib/additions";

export const additionLabels: Record<AdditionStatus, string> = { pending: "접수", approved: "등록 완료", rejected: "미반영" };
const dateFormat = new Intl.DateTimeFormat("ko-KR", { dateStyle: "medium", timeZone: "Asia/Seoul" });

export function AdditionCard({ entry, children }: { entry: AdditionRequest; children?: ReactNode }) {
  return <article className="correction-card">
    <header className="correction-card-header">
      <h3>{entry.name}</h3>
      <span className={`correction-status correction-status-${entry.status}`}>{additionLabels[entry.status]}</span>
    </header>
    <p className="correction-dates">
      {entry.username && <span>요청자 {entry.username}</span>}
      <span>접수 <time dateTime={entry.createdAt.toISOString()}>{dateFormat.format(entry.createdAt)}</time></span>
      {entry.reviewedAt && <span>처리 <time dateTime={entry.reviewedAt.toISOString()}>{dateFormat.format(entry.reviewedAt)}</time></span>}
    </p>
    <dl className="correction-values">
      <div><dt>미니어처 특징</dt><dd>{entry.description}</dd></div>
      {entry.evidenceUrl && <div><dt>참고 링크</dt><dd><a className="correction-text-link" href={entry.evidenceUrl} target="_blank" rel="noopener noreferrer">{entry.evidenceUrl}</a></dd></div>}
      {entry.reviewNote && <div><dt>미반영 사유</dt><dd>{entry.reviewNote}</dd></div>}
      {entry.status === "approved" && <div><dt>등록 결과</dt><dd>{entry.itemId
        ? <Link className="correction-text-link" href={`/items/${entry.itemId}`}>등록된 미니어처 보기</Link>
        : "등록 후 삭제된 미니어처입니다."}</dd></div>}
    </dl>
    {children}
  </article>;
}
