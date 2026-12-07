import "server-only";
import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { database, transaction } from "./db";
import { cleanupPhotos, PhotoValidationError, type PreparedPhoto } from "./storage";
import { isItemId } from "./validation";
import type { Item, ItemInput, ItemPhotoOrder } from "./types";

const itemColumns = `id, name, company, alcohol_content AS "alcoholContent", volume, remarks,
  category, production_method AS "productionMethod", geographical_classification AS "geographicalClassification",
  bottle_material AS "bottleMaterial"`;
const itemSearchFilter = `($1 = '' OR strpos(lower(name), lower($1)) > 0 OR strpos(lower(company), lower($1)) > 0)
  AND ($2 = '' OR category = $2)`;
const catalogOrders = {
  recent: "sort_order DESC",
  oldest: "sort_order ASC",
  "name-asc": "lower(name) ASC, sort_order DESC",
  "name-desc": "lower(name) DESC, sort_order DESC",
  "wish-desc": "rank_count DESC, sort_order DESC",
  "wish-asc": "rank_count ASC, sort_order DESC",
  "collection-desc": "rank_count DESC, sort_order DESC",
  "collection-asc": "rank_count ASC, sort_order DESC",
} as const;
export type CatalogSort = keyof typeof catalogOrders;
export function normalizeCatalogSort(value?: string): CatalogSort {
  return value && Object.hasOwn(catalogOrders, value) ? value as CatalogSort : "recent";
}

interface CatalogItem extends Item {
  wishCount: number;
  collectionCount: number;
  isWished: boolean;
  isCollected: boolean;
}

type MembershipTable = "user_wishes" | "user_collections";

// Read both counts and viewer flags in the same snapshot. A count already used to rank
// the entire result can be reused; the other counts only need the items on this page.
function membershipColumns(viewerParameter: string, rankedTable?: MembershipTable) {
  const count = (table: MembershipTable) => table === rankedTable ? "i.rank_count"
    : `(SELECT count(*)::int FROM ${table} WHERE item_id=i.id)`;
  const belongsToViewer = (table: MembershipTable) =>
    `EXISTS (SELECT 1 FROM ${table} WHERE user_id=${viewerParameter}::uuid AND item_id=i.id)`;
  return `${count("user_wishes")} AS "wishCount", ${count("user_collections")} AS "collectionCount",
    ${belongsToViewer("user_wishes")} AS "isWished", ${belongsToViewer("user_collections")} AS "isCollected"`;
}

const catalogWriteLockSql = "SELECT pg_advisory_xact_lock(14050601)";
// Keep PostgreSQL's full microsecond precision across the form round trip.
const editVersionSql = "(extract(epoch FROM updated_at) * 1000000)::bigint::text";
export class ItemEditConflict extends Error {}
export class ItemEditUnconfirmed extends Error {}
export class ItemCreationUnconfirmed extends Error {}
export class AdditionUnavailable extends Error {}

async function attachPhotos<T extends Item>(rows: T[]): Promise<T[]> {
  if (!rows.length) return [];
  const { rows: photos } = await database().query(
    `SELECT id, item_id, '/media/' || original_key AS "originalUrl", '/media/' || thumbnail_key AS "thumbnailUrl",
     '/media/' || detail_key AS "detailUrl" FROM item_photos WHERE item_id = ANY($1::uuid[]) ORDER BY position`,
    [rows.map((row) => row.id)],
  );
  return rows.map((row) => ({ ...row, alcoholContent: Number(row.alcoholContent), photos: photos.filter((photo) => photo.item_id === row.id).map(({ item_id: _itemId, ...photo }) => photo) }));
}

function requestedPageNumber(value?: number | string) {
  const requested = Number(value || 1);
  return Number.isFinite(requested) ? Math.max(1, Math.min(Number.MAX_SAFE_INTEGER, Math.floor(requested))) : 1;
}

const pageLimitSql = `LIMIT $4::int OFFSET (SELECT least($5::bigint - 1, greatest(total - 1, 0) / $4::int) * $4::int FROM totals)`;

async function itemPage<T extends Item & { total: number }>(rows: T[], limit: number, requestedPage: number) {
  const total = rows[0]?.total ?? 0;
  const pageCount = Math.max(1, Math.ceil(total / limit));
  const items = rows.map(({ total: _total, ...item }) => item);
  return { items: await attachPhotos(items), total, page: Math.min(pageCount, requestedPage), pageCount };
}

export async function listItems(options: {
  search?: string; category?: string; page?: number | string; limit?: number;
  collectionUserId?: string; viewerId?: string; sort?: string;
  excludeWished?: boolean; excludeCollected?: boolean;
} = {}) {
  const limit = Math.max(1, Math.min(40, Math.floor(options.limit || 10)));
  const search = (options.search || "").trim().slice(0, 500);
  const category = options.category || "";
  const sort = normalizeCatalogSort(options.sort);
  const order = catalogOrders[sort];
  const rankedTable = sort.startsWith("wish-") ? "user_wishes"
    : sort.startsWith("collection-") ? "user_collections" : undefined;
  const rankJoin = rankedTable ? `LEFT JOIN (
    SELECT r.item_id, count(*)::int AS members FROM ${rankedTable} r
    JOIN matching m ON m.id=r.item_id GROUP BY r.item_id
  ) ranks ON ranks.item_id=matching.id` : "";
  const requestedPage = requestedPageNumber(options.page);

  // Compute the total and clamp the requested page in the same snapshot as the rows.
  const { rows } = await database().query<CatalogItem & { total: number }>(
    `WITH matching AS NOT MATERIALIZED (
      SELECT * FROM catalog_items WHERE ${itemSearchFilter}
        AND ($3::uuid IS NULL OR EXISTS (SELECT 1 FROM user_collections c WHERE c.item_id=catalog_items.id AND c.user_id=$3))
        AND (NOT $7::boolean OR NOT EXISTS (SELECT 1 FROM user_wishes w WHERE w.user_id=$6::uuid AND w.item_id=catalog_items.id))
        AND (NOT $8::boolean OR NOT EXISTS (SELECT 1 FROM user_collections c WHERE c.user_id=$6::uuid AND c.item_id=catalog_items.id))
    ), totals AS (SELECT count(*)::int AS total FROM matching), page_items AS (
      SELECT matching.* ${rankedTable ? ", COALESCE(ranks.members, 0) AS rank_count" : ""}
      FROM matching ${rankJoin} ORDER BY ${order}
      ${pageLimitSql}
    )
    SELECT ${itemColumns}, ${membershipColumns("$6", rankedTable)}, total
    FROM totals CROSS JOIN page_items i ORDER BY ${order}`,
    [search, category, options.collectionUserId || null, limit, requestedPage, options.viewerId || null,
      !!options.viewerId && !!options.excludeWished, !!options.viewerId && !!options.excludeCollected],
  );
  return itemPage(rows, limit, requestedPage);
}

export async function listWishedItems(userId: string, options: { search: string; category: string; page?: string }) {
  const limit = 20;
  const requestedPage = requestedPageNumber(options.page);
  const { rows } = await database().query<Item & { total: number }>(
    `WITH matching AS NOT MATERIALIZED (
      SELECT i.*, w.created_at AS wished_at FROM catalog_items i JOIN user_wishes w ON w.item_id=i.id
      WHERE ${itemSearchFilter} AND w.user_id=$3
    ), totals AS (SELECT count(*)::int AS total FROM matching)
    SELECT ${itemColumns}, total FROM matching CROSS JOIN totals
    ORDER BY wished_at DESC, id DESC ${pageLimitSql}`,
    [options.search, options.category, userId, limit, requestedPage],
  );
  return itemPage(rows, limit, requestedPage);
}

export async function getWishedCategoryCounts(userId: string): Promise<Record<string, number>> {
  const { rows } = await database().query<{ category: string; count: number }>(
    `SELECT category, count(*)::int AS count FROM catalog_items JOIN user_wishes w ON w.item_id=catalog_items.id
     WHERE w.user_id=$1 GROUP BY category ORDER BY category`, [userId],
  );
  return Object.fromEntries(rows.map(({ category, count }) => [category, count]));
}

export async function getItem(id: string, viewerId?: string) {
  if (!isItemId(id)) return null;
  const { rows } = await database().query<CatalogItem & { editVersion: string }>(
    `SELECT ${itemColumns}, ${editVersionSql} AS "editVersion", ${membershipColumns("$2")}
     FROM catalog_items i WHERE i.id=$1`, [id, viewerId || null],
  );
  return (await attachPhotos(rows))[0] || null;
}

export async function getCategoryCounts(collectionUserId?: string): Promise<Record<string, number>> {
  const { rows } = await database().query(
    `SELECT category, count(*)::int AS count FROM catalog_items
     WHERE ($1::uuid IS NULL OR EXISTS (SELECT 1 FROM user_collections c WHERE c.item_id=catalog_items.id AND c.user_id=$1))
     GROUP BY category ORDER BY category`, [collectionUserId || null],
  );
  return Object.fromEntries(rows.map(({ category, count }) => [category, count]));
}

export async function nextTestItemNumber(): Promise<string> {
  const { rows } = await database().query("SELECT nextval('test_item_number') AS number");
  return String(rows[0].number).padStart(4, "0");
}

async function existingPhotos(client: PoolClient, id?: string): Promise<PreparedPhoto[]> {
  const { rows } = await client.query<PreparedPhoto>(
    `SELECT id, original_key AS "originalKey", thumbnail_key AS "thumbnailKey", detail_key AS "detailKey", original_type AS "originalType"
     FROM item_photos ${id ? "WHERE item_id = $1" : ""}`, id ? [id] : [],
  );
  return rows;
}

const invalidPhotoOrderMessage = "사진 목록을 확인할 수 없습니다. 최신 내용을 열어 다시 시도해 주세요.";

function arrangePhotos(current: PreparedPhoto[], uploads: PreparedPhoto[], order: ItemPhotoOrder) {
  const remaining = new Map(current.map(photo => [photo.id, photo]));
  let uploadIndex = 0;
  const ordered = order.map(id => {
    const photo = id === null ? uploads[uploadIndex++] : remaining.get(id);
    if (!photo) throw new PhotoValidationError(invalidPhotoOrderMessage);
    if (id !== null) remaining.delete(id);
    return photo;
  });
  if (uploadIndex !== uploads.length) throw new PhotoValidationError(invalidPhotoOrderMessage);
  return { ordered, removed: [...remaining.values()] };
}

function readAfterCatalogWrite<T>(read: (client: PoolClient) => Promise<T>) {
  return transaction(async client => {
    await client.query("SET TRANSACTION ISOLATION LEVEL READ COMMITTED");
    // Take the recovery snapshot after a possible COMMIT has released the write lock.
    await client.query(catalogWriteLockSql);
    return read(client);
  });
}

async function photoReplacementCommitted(itemId: string, transactionId: string): Promise<boolean> {
  // A later edit or deletion may already have changed which photos the item references.
  const result = await readAfterCatalogWrite(client => client.query<{ status: string | null }>(
    "SELECT pg_xact_status($1::xid8) AS status", [transactionId],
  )).catch(() => null);
  const status = result?.rows[0]?.status;
  if (status === "committed") return true;
  if (status === "aborted") return false;
  console.error("DB 연결 복구 후 사진 변경 결과와 업로드 파일을 확인해 주세요.", itemId, transactionId);
  throw new ItemEditUnconfirmed();
}

export async function saveItem(input: ItemInput, photos: PreparedPhoto[], edit?: { id: string; version: string; photoOrder?: ItemPhotoOrder },
  addition?: { requestId: string; adminId: string }): Promise<string> {
  const id = edit?.id ?? randomUUID();
  let removedPhotos: PreparedPhoto[] = [];
  let readyToCommit = false;
  let replacementTransactionId: string | undefined;
  try {
    if (edit && photos.length && edit.photoOrder === undefined) throw new PhotoValidationError(invalidPhotoOrderMessage);
    await transaction(async (client) => {
      await client.query(catalogWriteLockSql);
      let orderedPhotos = photos;
      const values = [id, input.name, input.company, input.alcoholContent, input.volume, input.remarks,
        input.category, input.productionMethod, input.geographicalClassification, input.bottleMaterial];
      if (edit) {
        if (addition) throw new AdditionUnavailable();
        if (!isItemId(id)) throw new Error("항목을 찾을 수 없습니다.");
        const result = await client.query<{ transactionId: string }>(
          `UPDATE catalog_items SET name=$2, company=$3, alcohol_content=$4, volume=$5, remarks=$6,
           category=$7, production_method=$8, geographical_classification=$9, bottle_material=$10,
           updated_at=GREATEST(clock_timestamp(), updated_at + interval '1 microsecond')
           WHERE id=$1 AND ${editVersionSql}=$11
           RETURNING pg_current_xact_id()::text AS "transactionId"`, [...values, edit.version],
        );
        if (!result.rowCount) {
          const existing = await client.query("SELECT 1 FROM catalog_items WHERE id=$1", [id]);
          if (existing.rowCount) throw new ItemEditConflict();
          throw new Error("항목을 찾을 수 없습니다.");
        }
        if (edit.photoOrder !== undefined) {
          replacementTransactionId = result.rows[0].transactionId;
          const current = await existingPhotos(client, id);
          const arranged = arrangePhotos(current, photos, edit.photoOrder);
          orderedPhotos = arranged.ordered;
          removedPhotos = arranged.removed;
          await client.query("DELETE FROM item_photos WHERE item_id=$1", [id]);
        }
      } else {
        await client.query(
          `INSERT INTO catalog_items (id,name,company,alcohol_content,volume,remarks,category,production_method,geographical_classification,bottle_material)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`, values,
        );
        if (addition) {
          const result = await client.query(
            `UPDATE addition_requests SET status='approved', item_id=$2, reviewed_by=$3, reviewed_at=now()
             WHERE id=$1 AND status='pending'`, [addition.requestId, id, addition.adminId],
          );
          if (!result.rowCount) throw new AdditionUnavailable();
        }
      }
      for (const [position, photo] of orderedPhotos.entries()) {
        await client.query(
          `INSERT INTO item_photos (id,item_id,position,original_key,thumbnail_key,detail_key,original_type) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
          [photo.id, id, position, photo.originalKey, photo.thumbnailKey, photo.detailKey, photo.originalType],
        );
      }
      readyToCommit = true;
    });
  } catch (error) {
    if (readyToCommit && !edit) {
      try {
        const item = await readAfterCatalogWrite(client => client.query("SELECT 1 FROM catalog_items WHERE id=$1", [id]));
        if (item.rowCount) return id;
      } catch {
        console.error("DB 연결 복구 후 미니어처 등록 여부를 확인해 주세요.", id);
        throw new ItemCreationUnconfirmed();
      }
      await cleanupPhotos(photos);
    } else if (readyToCommit && replacementTransactionId) {
      if (await photoReplacementCommitted(id, replacementTransactionId)) {
        await cleanupPhotos(removedPhotos);
        return id;
      }
      await cleanupPhotos(photos);
    } else if (photos.length) {
      try {
        const referenced = await readAfterCatalogWrite(async client => {
          const { rows } = await client.query<{ id: string }>(
            "SELECT id FROM item_photos WHERE id = ANY($1::uuid[])", [photos.map((photo) => photo.id)],
          );
          return new Set(rows.map((row) => row.id));
        });
        await cleanupPhotos(photos.filter((photo) => !referenced.has(photo.id)));
      } catch {
        console.error("DB 연결 복구 후 미참조 업로드 파일 확인이 필요합니다.");
      }
    }
    throw error;
  }
  await cleanupPhotos(removedPhotos);
  return id;
}

export async function removeItem(id: string): Promise<void> {
  if (!isItemId(id)) throw new Error("항목을 찾을 수 없습니다.");
  const photos = await transaction(async (client) => {
    await client.query(catalogWriteLockSql);
    const photos = await existingPhotos(client, id);
    await client.query("DELETE FROM catalog_items WHERE id=$1", [id]);
    return photos;
  });
  await cleanupPhotos(photos);
}

export async function removeAllItems(): Promise<void> {
  const photos = await transaction(async (client) => {
    await client.query(catalogWriteLockSql);
    const photos = await existingPhotos(client);
    await client.query("DELETE FROM catalog_items");
    return photos;
  });
  await cleanupPhotos(photos);
}
