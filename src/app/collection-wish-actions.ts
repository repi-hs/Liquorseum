"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getUser } from "@/lib/auth";
import { database } from "@/lib/db";
import type { CollectionActionState, WishActionState } from "@/lib/types";
import { isItemId } from "@/lib/validation";

export async function setCollectionAction(_previous: CollectionActionState, form: FormData): Promise<CollectionActionState> {
  const itemId = String(form.get("itemId") || "");
  if (!isItemId(itemId)) return { error: "미니어처를 찾을 수 없습니다." };
  const destination = `/items/${itemId}`;
  const user = await getUser();
  if (!user) redirect(`/login?returnTo=${encodeURIComponent(destination)}`);
  const collected = form.get("collected");
  if (collected !== "1" && collected !== "0") return { error: "소장 상태를 확인해 주세요." };
  try {
    if (collected === "1") {
      const item = await database().query("SELECT id FROM catalog_items WHERE id=$1", [itemId]);
      if (!item.rowCount) return { error: "삭제되었거나 존재하지 않는 미니어처입니다." };
      await database().query(
        "INSERT INTO user_collections(user_id,item_id) VALUES ($1,$2) ON CONFLICT DO NOTHING", [user.id, itemId],
      );
    } else {
      await database().query("DELETE FROM user_collections WHERE user_id=$1 AND item_id=$2", [user.id, itemId]);
    }
  } catch (error) {
    console.error("소장 상태 저장 실패", (error as Error).name);
    return { error: "소장 상태를 저장하지 못했습니다. 잠시 후 다시 시도해 주세요." };
  }
  revalidatePath("/", "layout");
  return { notice: collected === "1" ? "collected" : "collection-removed" };
}

export async function setWishAction(_previous: WishActionState, form: FormData): Promise<WishActionState> {
  const itemId = form.get("itemId");
  if (typeof itemId !== "string" || !isItemId(itemId)) return { error: "미니어처를 찾을 수 없습니다." };
  const user = await getUser();
  if (!user) redirect(`/login?returnTo=${encodeURIComponent(`/items/${itemId}`)}`);
  const wished = form.get("wished");
  if (wished !== "1" && wished !== "0") return { error: "찜 상태를 확인해 주세요." };

  try {
    if (wished === "1") {
      const result = await database().query(
        `WITH item AS (SELECT id FROM catalog_items WHERE id=$2), added AS (
           INSERT INTO user_wishes(user_id,item_id) SELECT $1,id FROM item ON CONFLICT DO NOTHING
         ) SELECT id FROM item`,
        [user.id, itemId],
      );
      if (!result.rowCount) return { error: "삭제되었거나 존재하지 않는 미니어처입니다." };
    } else {
      await database().query("DELETE FROM user_wishes WHERE user_id=$1 AND item_id=$2", [user.id, itemId]);
    }
  } catch (error) {
    console.error("찜 상태 저장 실패", (error as Error).name);
    return { error: "찜 상태를 저장하지 못했습니다. 잠시 후 다시 시도해 주세요." };
  }

  revalidatePath(`/items/${itemId}`);
  revalidatePath("/wishlist");
  revalidatePath("/");
  revalidatePath("/search");
  return { notice: wished === "1" ? "wished" : "wish-removed" };
}
