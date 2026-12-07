"use client";

import { useActionState } from "react";
import { submitCorrectionAction } from "@/app/correction-actions";
import { correctionFields, correctionLimits, type CorrectionFormState } from "@/lib/correction-fields";

export function CorrectionRequestForm({ itemId }: { itemId: string }) {
  const [state, action, pending] = useActionState<CorrectionFormState, FormData>(submitCorrectionAction, {});

  return <form action={action} key={JSON.stringify(state.values ?? {})} className="correction-form">
    <input type="hidden" name="itemId" value={itemId} />
    {state.error && <p className="field-error" role="alert">{state.error}</p>}
    <div className="form-field">
      <label htmlFor="correction-field">정정할 항목</label>
      <select id="correction-field" name="field" className="site-select" defaultValue={state.values?.field ?? ""} required>
        <option value="" disabled>항목 선택</option>
        {correctionFields.map(({ key, label }) => <option value={key} key={key}>{label}</option>)}
      </select>
    </div>
    <div className="form-field">
      <label htmlFor="correction-value">제안하는 값</label>
      <input id="correction-value" name="proposedValue" maxLength={correctionLimits.proposedValue} defaultValue={state.values?.proposedValue ?? ""} required />
    </div>
    <div className="form-field">
      <label htmlFor="correction-reason">정정 이유</label>
      <textarea id="correction-reason" name="reason" rows={4} maxLength={correctionLimits.reason} defaultValue={state.values?.reason ?? ""} required />
    </div>
    <div className="form-field">
      <label htmlFor="correction-evidence">근거 링크 (선택)</label>
      <input id="correction-evidence" name="evidenceUrl" type="url" inputMode="url" placeholder="https://" maxLength={correctionLimits.evidenceUrl} defaultValue={state.values?.evidenceUrl ?? ""} aria-describedby="correction-evidence-hint" />
      <p className="field-hint" id="correction-evidence-hint">제조사 페이지나 라벨 사진을 확인할 수 있는 주소를 입력해 주세요.</p>
    </div>
    <button className="primary-button" disabled={pending}>{pending ? "보내는 중..." : "정정 요청 보내기"}</button>
  </form>;
}
