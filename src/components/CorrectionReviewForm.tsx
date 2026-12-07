"use client";

import { useActionState, useState } from "react";
import { reviewCorrectionAction } from "@/app/correction-actions";
import { correctionLimits, type CorrectionFormState } from "@/lib/correction-fields";

export function CorrectionReviewForm({ requestId, canApply, applyNeedsReason }: {
  requestId: string;
  canApply: boolean;
  applyNeedsReason: boolean;
}) {
  const [state, action, pending] = useActionState<CorrectionFormState, FormData>(reviewCorrectionAction, {});
  const [status, setStatus] = useState<string>();
  const requestedStatus = status ?? state.values?.status ?? "";
  const selectedStatus = requestedStatus === "applied" && !canApply ? "" : requestedStatus;
  const reasonRequired = selectedStatus === "rejected" || (selectedStatus === "applied" && applyNeedsReason);
  const statusId = `review-status-${requestId}`;
  const noteId = `review-note-${requestId}`;

  return <form action={action} key={JSON.stringify(state.values ?? {})} className="correction-form correction-review-form">
    <input type="hidden" name="requestId" value={requestId} />
    {state.error && <p className="field-error" role="alert">{state.error}</p>}
    <div className="form-field">
      <label htmlFor={statusId}>처리 결과</label>
      <select id={statusId} name="status" className="site-select" value={selectedStatus} onChange={event => setStatus(event.target.value)} required>
        <option value="" disabled>처리 결과 선택</option>
        <option value="applied" disabled={!canApply}>반영</option>
        <option value="rejected">미반영</option>
      </select>
    </div>
    <div className="form-field">
      <label htmlFor={noteId}>처리 사유{reasonRequired ? " (필수)" : ""}</label>
      <textarea id={noteId} name="reviewNote" rows={3} required={reasonRequired} maxLength={correctionLimits.reviewNote} defaultValue={state.values?.reviewNote ?? ""} aria-describedby={`${noteId}-hint`} />
      <p className="field-hint" id={`${noteId}-hint`}>제안과 다른 값으로 반영하거나 미반영할 때는 사유를 입력해 주세요. 요청자에게 표시됩니다.</p>
    </div>
    <button className="primary-button" disabled={pending}>{pending ? "저장 중..." : "처리 결과 저장"}</button>
  </form>;
}
