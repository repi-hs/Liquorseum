"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { rejectAddition, submitAddition } from "@/lib/additions";
import { getUser, requireAdmin } from "@/lib/auth";
import type { ActionState } from "@/lib/types";
import { additionLimits, isItemId, parseEvidenceUrl, textValue } from "@/lib/validation";

export async function submitAdditionAction(_previous: ActionState, form: FormData): Promise<ActionState> {
  const user = await getUser();
  if (!user) redirect("/login?returnTo=%2Fadditions%2Fnew");

  const requestId = form.get("requestId");
  if (typeof requestId !== "string" || !isItemId(requestId)) return { error: "추가 요청 양식을 다시 열어 주세요." };
  const name = textValue(form, "name");
  const description = textValue(form, "description");
  const evidence = textValue(form, "evidenceUrl");
  const values = { requestId, name: name.slice(0, additionLimits.name), description: description.slice(0, additionLimits.description),
    evidenceUrl: evidence.slice(0, additionLimits.evidenceUrl) };
  if (!name || name.length > additionLimits.name || name.includes("\0")) return { error: "미니어처 이름은 1~100자로 입력해 주세요.", values };
  if (!description || description.length > additionLimits.description || description.includes("\0")) {
    return { error: "미니어처의 특징은 1~1000자로 입력해 주세요.", values };
  }
  const evidenceUrl = evidence ? parseEvidenceUrl(evidence, additionLimits.evidenceUrl) : null;
  const evidenceInput = form.get("evidenceUrl");
  if ((evidenceInput !== null && typeof evidenceInput !== "string") || (evidence && !evidenceUrl)) {
    return { error: "참고 링크는 올바른 http 또는 https 주소로 입력해 주세요.", values };
  }

  try {
    if (!await submitAddition(user.id, requestId, { name, description, evidenceUrl })) {
      return { error: "이미 사용한 요청 양식입니다. 새 추가 요청을 열어 주세요.", values };
    }
  } catch (error) {
    console.error("미니어처 추가 요청 접수 실패", (error as Error).name);
    return { error: "추가 요청을 접수하지 못했습니다. 잠시 후 다시 시도해 주세요.", values };
  }
  revalidatePath("/additions", "layout");
  revalidatePath("/admin/additions");
  redirect("/additions?submitted=1");
}

export async function rejectAdditionAction(_previous: ActionState, form: FormData): Promise<ActionState> {
  const admin = await requireAdmin("/admin/additions");
  const requestId = form.get("requestId");
  if (typeof requestId !== "string" || !isItemId(requestId)) return { error: "추가 요청을 찾을 수 없습니다." };
  const note = textValue(form, "reviewNote");
  const values = { reviewNote: note.slice(0, additionLimits.reviewNote) };
  if (!note || note.length > additionLimits.reviewNote || note.includes("\0")) {
    return { error: "미반영 사유를 1~1000자로 입력해 주세요.", values };
  }
  try {
    if (!await rejectAddition(requestId, admin.id, note)) return { error: "이미 처리되었거나 존재하지 않는 요청입니다.", values };
  } catch (error) {
    console.error("미니어처 추가 요청 미반영 실패", (error as Error).name);
    return { error: "처리 결과를 저장하지 못했습니다. 잠시 후 다시 시도해 주세요.", values };
  }
  revalidatePath("/additions");
  revalidatePath("/admin/additions");
  redirect("/admin/additions?reviewed=1");
}
