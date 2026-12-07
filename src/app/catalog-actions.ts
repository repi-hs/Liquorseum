"use server";

import { randomInt } from "node:crypto";
import sharp from "sharp";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { AdditionUnavailable, ItemCreationUnconfirmed, ItemEditConflict, ItemEditUnconfirmed, nextTestItemNumber, removeAllItems, removeItem, saveItem } from "@/lib/catalog";
import { bottleMaterialChoices } from "@/lib/choices";
import { preparePhotos, PhotoValidationError } from "@/lib/storage";
import { testPresets } from "@/lib/test-presets";
import type { ActionState, ItemFormState } from "@/lib/types";
import { isItemId, maxTestItemCount, parseItemPhotoOrder, selectedPhotos, validateItem } from "@/lib/validation";

async function saveForm(form: FormData, edit?: { id: string; version: string }, addition?: { requestId: string; adminId: string }): Promise<ItemFormState | string> {
  const { input, errors, values } = validateItem(form);
  if (edit && !edit.version) return { error: "편집 정보를 확인할 수 없습니다. 최신 내용을 열어 다시 시도해 주세요.", values, openLatest: true };
  if (Object.keys(errors).length) return { errors, values };
  try {
    const files = selectedPhotos(form);
    const orderField = form.get("photoOrder");
    const photoOrder = orderField === null ? undefined : parseItemPhotoOrder(orderField, files.length);
    const missingEditPhotoOrder = edit && files.length > 0 && photoOrder === undefined;
    if (photoOrder === null || missingEditPhotoOrder || (photoOrder !== undefined && !edit)) {
      return { errors: { photos: "사진 목록을 확인할 수 없습니다. 화면을 다시 열고 사진을 선택해 주세요." }, values };
    }
    const photos = files.length ? await preparePhotos(files) : [];
    return await saveItem(input, photos, edit && { ...edit, photoOrder }, addition);
  } catch (error) {
    if (error instanceof AdditionUnavailable) {
      return { error: "이미 처리되었거나 존재하지 않는 추가 요청입니다.", values };
    }
    if (error instanceof ItemEditConflict) {
      return { error: "이 항목에 새로운 변경 사항이 있어 지금 입력한 내용을 저장하지 못했습니다.", values, openLatest: true };
    }
    if (error instanceof ItemEditUnconfirmed) {
      return { error: "사진 변경 결과를 확인할 수 없습니다. 최신 내용을 열어 저장된 사진을 확인해 주세요.", values, openLatest: true };
    }
    if (error instanceof ItemCreationUnconfirmed) {
      return { error: "등록 결과를 확인할 수 없습니다. 다시 등록하기 전에 도감에서 등록 여부를 확인해 주세요.", values };
    }
    if (error instanceof PhotoValidationError) return { errors: { photos: error.message }, values };
    console.error("미니어처 저장 실패", (error as Error).name);
    return { error: "저장 중 오류가 발생했습니다. 입력 내용을 확인하고 다시 시도해 주세요.", values };
  }
}

export async function createItemAction(_previous: ActionState, form: FormData): Promise<ActionState> {
  await requireAdmin();
  const result = await saveForm(form);
  if (typeof result !== "string") return result;
  revalidatePath("/", "layout");
  redirect("/?notice=created");
}

export async function approveAdditionAction(_previous: ItemFormState, form: FormData): Promise<ItemFormState> {
  const admin = await requireAdmin("/admin/additions");
  const requestId = form.get("requestId");
  if (typeof requestId !== "string" || !isItemId(requestId)) return { error: "추가 요청을 찾을 수 없습니다." };
  const result = await saveForm(form, undefined, { requestId, adminId: admin.id });
  if (typeof result !== "string") return result;
  revalidatePath("/", "layout");
  redirect("/admin/additions?reviewed=1");
}

export async function updateItemAction(_previous: ItemFormState, form: FormData): Promise<ItemFormState> {
  await requireAdmin();
  const id = String(form.get("id") || "");
  if (!isItemId(id)) return { error: "수정할 항목을 찾을 수 없습니다." };
  const token = form.get("editVersion");
  const version = typeof token === "string" && /^\d{1,19}$/.test(token) ? token : "";
  const result = await saveForm(form, { id, version });
  if (typeof result !== "string") return { ...result, editVersion: version };
  revalidatePath("/", "layout");
  redirect(`/items/${result}?notice=updated`);
}

export async function deleteItemAction(form: FormData): Promise<void> {
  await requireAdmin();
  try {
    await removeItem(String(form.get("id") || ""));
  } catch (error) {
    console.error("미니어처 삭제 실패", (error as Error).name);
    redirect("/?error=delete-failed");
  }
  revalidatePath("/", "layout");
  redirect("/?notice=deleted");
}

export async function deleteAllAction(form: FormData): Promise<void> {
  await requireAdmin();
  if (form.get("confirmation") !== "DELETE ALL") redirect("/?error=confirmation-invalid");
  try {
    await removeAllItems();
  } catch (error) {
    console.error("미니어처 전체 삭제 실패", (error as Error).name);
    redirect("/?error=delete-failed");
  }
  revalidatePath("/", "layout");
  redirect("/?notice=all-deleted");
}

async function createTestItem() {
  const number = await nextTestItemNumber();
  const preset = testPresets[randomInt(testPresets.length)];
  const colors = [["#efe8dd", "#2f1c0a"], ["#e2ebe7", "#1c3d32"], ["#e8e4ef", "#362849"], ["#eee2e2", "#542424"], ["#e1e8f1", "#223752"]];
  const [background, foreground] = colors[randomInt(colors.length)];
  const png = await sharp(Buffer.from(`<svg width="1024" height="1024" xmlns="http://www.w3.org/2000/svg"><rect width="1024" height="1024" fill="${background}"/><text x="512" y="590" font-size="220" text-anchor="middle" fill="${foreground}">${number}</text></svg>`)).png().toBuffer();
  const photos = await preparePhotos([new File([new Uint8Array(png)], "test.png", { type: "image/png" })]);
  await saveItem({
    name: `실험 항목 #${number} · ${preset.label}`, company: preset.company,
    alcoholContent: randomInt(350, 601) / 10, volume: [30, 50, 100, 200, 350, 500, 700][randomInt(7)],
    remarks: "목록과 상세 화면 확인용 실험 항목", category: preset.category,
    productionMethod: preset.productionMethod, geographicalClassification: preset.geographicalClassification,
    bottleMaterial: bottleMaterialChoices[randomInt(bottleMaterialChoices.length)][0],
  }, photos);
}

export async function createTestItemAction(form: FormData): Promise<void> {
  await requireAdmin();
  const rawCount = form.get("count") ?? "1";
  const count = Number(rawCount);
  if (typeof rawCount !== "string" || !Number.isInteger(count) || count < 1 || count > maxTestItemCount) {
    redirect("/?error=test-count-invalid");
  }
  let created = 0;
  try {
    for (; created < count; created++) await createTestItem();
  } catch (error) {
    revalidatePath("/", "layout");
    if (error instanceof ItemCreationUnconfirmed) redirect(`/?error=test-unconfirmed-${created}`);
    console.error("실험 항목 생성 실패", (error as Error).name);
    if (created) redirect(`/?error=test-stopped-${created}`);
    redirect("/?error=test-failed");
  }
  revalidatePath("/", "layout");
  redirect(count === 1 ? "/?notice=test-created" : `/?notice=test-created-${count}`);
}
