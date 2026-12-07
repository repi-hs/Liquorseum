import Link from "next/link";
import type { ReactNode } from "react";
import { correctionFieldLabel, correctionStatusLabel, type CorrectionField, type CorrectionStatus } from "@/lib/correction-fields";

type CorrectionEntry = {
  itemId: string | null;
  itemName: string;
  field: CorrectionField;
  originalValue: string;
  proposedValue: string;
  appliedValue: string | null;
  reason: string;
  evidenceUrl: string | null;
  status: CorrectionStatus;
  reviewNote: string | null;
  createdAt: Date;
  reviewedAt: Date | null;
};

const dateFormat = new Intl.DateTimeFormat("ko-KR", { dateStyle: "medium", timeZone: "Asia/Seoul" });

function formatAppliedValue(field: CorrectionField, value: string | null): string {
  if (value === null) return "기록 없음";
  if (value === "") return "등록된 값 없음";
  if (field === "alcoholContent") return `${value}%`;
  if (field === "volume") return `${value}ml`;
  return value;
}

export function CorrectionCard({ entry, currentValue, requester, children }: {
  entry: CorrectionEntry;
  currentValue?: string | null;
  requester?: string | null;
  children?: ReactNode;
}) {
  return <article className="correction-card">
    <header className="correction-card-header">
      <h3>{entry.itemId
        ? <Link className="correction-text-link" href={`/items/${entry.itemId}`}>{entry.itemName}</Link>
        : entry.itemName}</h3>
      <span className={`correction-status correction-status-${entry.status}`}>{correctionStatusLabel(entry.status)}</span>
    </header>
    <p className="correction-dates">
      {requester !== undefined && <span>요청자 {requester ?? "탈퇴한 회원"}</span>}
      <span>접수 <time dateTime={entry.createdAt.toISOString()}>{dateFormat.format(entry.createdAt)}</time></span>
      {entry.reviewedAt && <span>처리 <time dateTime={entry.reviewedAt.toISOString()}>{dateFormat.format(entry.reviewedAt)}</time></span>}
    </p>
    <dl className="correction-values">
      <div><dt>정정 항목</dt><dd>{correctionFieldLabel(entry.field)}</dd></div>
      <div><dt>접수 당시 값</dt><dd>{entry.originalValue || "등록된 값 없음"}</dd></div>
      {currentValue !== undefined && <div><dt>현재 값</dt><dd>{currentValue === null ? "삭제된 미니어처" : currentValue || "등록된 값 없음"}</dd></div>}
      <div><dt>제안하는 값</dt><dd>{entry.proposedValue}</dd></div>
      {entry.status === "applied" && <div><dt>실제 반영값</dt><dd>{formatAppliedValue(entry.field, entry.appliedValue)}</dd></div>}
      {entry.reviewNote && <div><dt>처리 사유</dt><dd>{entry.reviewNote}</dd></div>}
      <div><dt>정정 이유</dt><dd>{entry.reason}</dd></div>
      {entry.evidenceUrl && <div><dt>근거 링크</dt><dd><a className="correction-text-link" href={entry.evidenceUrl} target="_blank" rel="noopener noreferrer">{entry.evidenceUrl}</a></dd></div>}
    </dl>
    {children}
  </article>;
}
