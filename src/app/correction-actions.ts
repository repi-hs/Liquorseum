"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getUser, requireAdmin } from "@/lib/auth";
import { correctionFields, correctionLimits, type CorrectionFormState } from "@/lib/correction-fields";
import { reviewCorrection, submitCorrection } from "@/lib/corrections";
import { isItemId, parseEvidenceUrl, textValue } from "@/lib/validation";

export async function submitCorrectionAction(_previous: CorrectionFormState, form: FormData): Promise<CorrectionFormState> {
  const itemId = form.get("itemId");
  if (typeof itemId !== "string" || !isItemId(itemId)) return { error: "미니어처를 찾을 수 없습니다." };
  const user = await getUser();
  if (!user) redirect(`/login?returnTo=${encodeURIComponent(`/items/${itemId}/correction`)}`);

  const field = correctionFields.find(({ key }) => key === form.get("field"))?.key;
  const proposedValue = textValue(form, "proposedValue");
  const reason = textValue(form, "reason");
  const evidence = textValue(form, "evidenceUrl");
  const values = {
    field: field ?? "",
    proposedValue: proposedValue.slice(0, correctionLimits.proposedValue),
    reason: reason.slice(0, correctionLimits.reason),
    evidenceUrl: evidence.slice(0, correctionLimits.evidenceUrl),
  };
  if (!field) return { error: "정정할 항목을 선택해 주세요.", values };
  if (!proposedValue || proposedValue.length > correctionLimits.proposedValue || proposedValue.includes("\0")) {
    return { error: `제안 값은 1~${correctionLimits.proposedValue}자로 입력해 주세요.`, values };
  }
  if (!reason || reason.length > correctionLimits.reason || reason.includes("\0")) {
    return { error: `정정 이유는 1~${correctionLimits.reason}자로 입력해 주세요.`, values };
  }
  const evidenceInput = form.get("evidenceUrl");
  const evidenceUrl = evidence ? parseEvidenceUrl(evidence, correctionLimits.evidenceUrl) : null;
  if ((evidenceInput !== null && typeof evidenceInput !== "string") || (evidence && !evidenceUrl)) {
    return { error: "근거 링크는 올바른 http 또는 https 주소로 입력해 주세요.", values };
  }

  try {
    const result = await submitCorrection(user.id, itemId, { field, proposedValue, reason, evidenceUrl });
    if (result === "missing") return { error: "삭제되었거나 존재하지 않는 미니어처입니다.", values };
    if (result === "unchanged") return { error: "제안 값이 현재 정보와 같습니다.", values };
    if (result === "duplicate") return { error: "이 항목에 대해 이미 접수된 요청이 있습니다.", values };
  } catch (error) {
    console.error("정정 요청 접수 실패", (error as Error).name);
    return { error: "요청을 접수하지 못했습니다. 잠시 후 다시 시도해 주세요.", values };
  }
  revalidatePath("/corrections");
  revalidatePath("/admin/corrections");
  redirect("/corrections?submitted=1");
}

export async function reviewCorrectionAction(_previous: CorrectionFormState, form: FormData): Promise<CorrectionFormState> {
  const admin = await requireAdmin("/admin/corrections");
  const requestId = form.get("requestId");
  if (typeof requestId !== "string" || !isItemId(requestId)) return { error: "정정 요청을 찾을 수 없습니다." };
  const status = form.get("status");
  const note = textValue(form, "reviewNote");
  const values = { status: typeof status === "string" ? status.slice(0, 16) : "", reviewNote: note.slice(0, correctionLimits.reviewNote) };
  if (status !== "applied" && status !== "rejected") return { error: "처리 결과를 선택해 주세요.", values };
  if (note.length > correctionLimits.reviewNote || note.includes("\0")) {
    return { error: `처리 메모는 ${correctionLimits.reviewNote}자 이하로 입력해 주세요.`, values };
  }
  if (status === "rejected" && !note) return { error: "미반영 이유를 입력해 주세요.", values };

  try {
    const result = await reviewCorrection(requestId, admin.id, status, note || null);
    if (result === "note-required") {
      return { error: "제안과 다른 값으로 반영할 때는 사유를 입력해 주세요.", values };
    }
    if (result === "unavailable") {
      return {
        error: status === "applied"
          ? "반영 처리할 수 없습니다. 요청이 아직 접수 상태인지, 해당 항목의 값이 정정되었는지 확인해 주세요."
          : "이미 처리되었거나 존재하지 않는 요청입니다.",
        values,
      };
    }
  } catch (error) {
    console.error("정정 요청 검토 저장 실패", (error as Error).name);
    return { error: "처리 결과를 저장하지 못했습니다. 잠시 후 다시 시도해 주세요.", values };
  }
  revalidatePath("/admin/corrections");
  revalidatePath("/corrections");
  redirect("/admin/corrections?reviewed=1");
}
