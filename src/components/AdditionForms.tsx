"use client";

import { useActionState } from "react";
import { rejectAdditionAction, submitAdditionAction } from "@/app/addition-actions";
import type { ActionState } from "@/lib/types";
import { additionLimits } from "@/lib/validation";

export function AdditionRequestForm({ requestId }: { requestId: string }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(submitAdditionAction, {});
  const values = state.values;
  return <form action={action} key={JSON.stringify(values ?? {})} className="correction-form">
    <input type="hidden" name="requestId" value={values?.requestId ?? requestId} />
    {state.error && <p className="field-error" role="alert">{state.error}</p>}
    <div className="form-field">
      <label htmlFor="addition-name">미니어처 이름</label>
      <input id="addition-name" name="name" required maxLength={additionLimits.name} defaultValue={values?.name ?? ""} />
    </div>
    <div className="form-field">
      <label htmlFor="addition-description">미니어처 특징</label>
      <textarea id="addition-description" name="description" required rows={4} maxLength={additionLimits.description}
        aria-describedby="addition-description-hint" defaultValue={values?.description ?? ""} />
      <p className="field-hint" id="addition-description-hint">병 모양, 라벨 문구, 용량 등 이 미니어처를 구별할 수 있는 특징을 적어 주세요.</p>
    </div>
    <div className="form-field">
      <label htmlFor="addition-evidence">참고 링크 (선택)</label>
      <input id="addition-evidence" name="evidenceUrl" type="url" inputMode="url" placeholder="https://" maxLength={additionLimits.evidenceUrl}
        defaultValue={values?.evidenceUrl ?? ""} aria-describedby="addition-evidence-hint" />
      <p className="field-hint" id="addition-evidence-hint">제품 정보나 라벨 사진을 볼 수 있는 주소를 입력해 주세요.</p>
    </div>
    <button className="primary-button" disabled={pending}>{pending ? "보내는 중..." : "추가 요청 보내기"}</button>
  </form>;
}

export function RejectAdditionForm({ requestId }: { requestId: string }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(rejectAdditionAction, {});
  const noteId = `addition-note-${requestId}`;
  return <details className="addition-reject" open={state.error ? true : undefined}>
    <summary>미반영 사유 작성</summary>
    <form action={action} key={JSON.stringify(state.values ?? {})} className="correction-form correction-review-form">
      <input type="hidden" name="requestId" value={requestId} />
      {state.error && <p className="field-error" role="alert">{state.error}</p>}
      <div className="form-field">
        <label htmlFor={noteId}>미반영 사유</label>
        <textarea id={noteId} name="reviewNote" required maxLength={additionLimits.reviewNote}
          rows={3} defaultValue={state.values?.reviewNote ?? ""} aria-describedby={`${noteId}-hint`} />
        <p className="field-hint" id={`${noteId}-hint`}>요청자에게 표시됩니다.</p>
      </div>
      <button className="primary-button" disabled={pending}>{pending ? "처리 중..." : "미반영 처리"}</button>
    </form>
  </details>;
}
