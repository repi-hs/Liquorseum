import "server-only";
import { database } from "./db";
import { isItemId } from "./validation";

export type AdditionStatus = "pending" | "approved" | "rejected";

export interface AdditionRequest {
  id: string;
  name: string;
  description: string;
  evidenceUrl: string | null;
  status: AdditionStatus;
  itemId: string | null;
  reviewNote: string | null;
  createdAt: Date;
  reviewedAt: Date | null;
  username?: string;
}

const columns = `r.id, r.name, r.description, r.evidence_url AS "evidenceUrl", r.status,
  r.item_id AS "itemId", r.review_note AS "reviewNote", r.created_at AS "createdAt", r.reviewed_at AS "reviewedAt"`;

export async function submitAddition(userId: string, requestId: string, input: {
  name: string; description: string; evidenceUrl: string | null;
}): Promise<boolean> {
  const values = [requestId, userId, input.name, input.description, input.evidenceUrl];
  const inserted = await database().query(
    `INSERT INTO addition_requests(id,user_id,name,description,evidence_url)
     VALUES ($1,$2,$3,$4,$5) ON CONFLICT (id) DO NOTHING`, values,
  );
  if (inserted.rowCount) return true;
  const replay = await database().query(
    `SELECT 1 FROM addition_requests WHERE id=$1 AND user_id=$2
     AND name=$3 AND description=$4 AND evidence_url IS NOT DISTINCT FROM $5`, values,
  );
  return Boolean(replay.rowCount);
}

async function listAdditions(requestedPage: number, scope: { userId: string } | { status: AdditionStatus }) {
  const pageSize = 20;
  const page = Number.isFinite(requestedPage) ? Math.min(Number.MAX_SAFE_INTEGER, Math.max(1, Math.floor(requestedPage))) : 1;
  const admin = "status" in scope;
  const { rows } = await database().query<AdditionRequest & { totalPages: number }>(
    `WITH matching AS NOT MATERIALIZED (
       SELECT ${columns}${admin ? ", u.username" : ""} FROM addition_requests r
       ${admin ? "JOIN app_users u ON u.id=r.user_id" : ""}
       WHERE ${admin ? "r.status" : "r.user_id"}=$1
     ), totals AS (SELECT greatest(1, (count(*) + $2::int - 1) / $2::int)::int AS "totalPages" FROM matching)
     SELECT matching.*, totals."totalPages" FROM matching CROSS JOIN totals
     ORDER BY "createdAt" DESC, id DESC LIMIT $2 OFFSET
       (SELECT (least($3::bigint, "totalPages") - 1) * $2::int FROM totals)`,
    [admin ? scope.status : scope.userId, pageSize, page],
  );
  const totalPages = rows[0]?.totalPages ?? 1;
  return { items: rows, totalPages, page: Math.min(page, totalPages) };
}

export function listOwnAdditions(userId: string, page: number) {
  return listAdditions(page, { userId });
}

export function listAdminAdditions(page: number, status: AdditionStatus) {
  return listAdditions(page, { status });
}

export async function getPendingAddition(requestId: string) {
  if (!isItemId(requestId)) return null;
  const { rows } = await database().query<AdditionRequest>(
    `SELECT ${columns}, u.username FROM addition_requests r JOIN app_users u ON u.id=r.user_id
     WHERE r.id=$1 AND r.status='pending'`, [requestId],
  );
  return rows[0] ?? null;
}

export async function rejectAddition(requestId: string, adminId: string, note: string): Promise<boolean> {
  const { rowCount } = await database().query(
    `UPDATE addition_requests SET status='rejected', review_note=$3, reviewed_by=$2, reviewed_at=now()
     WHERE id=$1 AND status='pending'`, [requestId, adminId, note],
  );
  return Boolean(rowCount);
}
