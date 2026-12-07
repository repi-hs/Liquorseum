import "server-only";
import { randomUUID } from "node:crypto";
import { database, transaction } from "./db";
import { correctionComparisonValue, matchesCorrectionValue, type CorrectionField, type CorrectionStatus } from "./correction-fields";

interface Correction {
  id: string;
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
}

interface AdminCorrection extends Correction {
  username: string;
  currentValue: string | null;
}

const pageSize = 20;
const correctionColumns = `r.id, r.item_id AS "itemId", r.item_name AS "itemName", r.field,
  r.original_value AS "originalValue", r.proposed_value AS "proposedValue", r.applied_value AS "appliedValue", r.reason,
  r.evidence_url AS "evidenceUrl", r.status, r.review_note AS "reviewNote",
  r.created_at AS "createdAt", r.reviewed_at AS "reviewedAt"`;

function catalogValue(field: "$4" | "r.field") {
  return `CASE ${field}
    WHEN 'name' THEN i.name
    WHEN 'category' THEN i.category
    WHEN 'productionMethod' THEN i.production_method
    WHEN 'geographicalClassification' THEN i.geographical_classification
    WHEN 'company' THEN i.company
    WHEN 'alcoholContent' THEN trim_scale(i.alcohol_content)::text
    WHEN 'bottleMaterial' THEN i.bottle_material
    WHEN 'volume' THEN COALESCE(i.volume::text, '')
    WHEN 'remarks' THEN i.remarks
  END`;
}

async function listCorrections<Row extends Correction>(requestedPage: number, options: {
  filter: "r.user_id=$1" | "r.status=$1";
  value: string;
  admin?: boolean;
}) {
  const page = Number.isFinite(requestedPage) ? Math.min(Number.MAX_SAFE_INTEGER, Math.max(1, Math.floor(requestedPage))) : 1;
  const columns = options.admin
    ? `${correctionColumns}, u.username, CASE WHEN i.id IS NOT NULL THEN ${catalogValue("r.field")} END AS "currentValue"`
    : correctionColumns;
  const joins = options.admin ? "JOIN app_users u ON u.id=r.user_id LEFT JOIN catalog_items i ON i.id=r.item_id" : "";
  const { rows } = await database().query<Row & { totalPages: number }>(
    `WITH matching AS NOT MATERIALIZED (
       SELECT * FROM correction_requests r WHERE ${options.filter}
     ), totals AS (SELECT greatest(1, (count(*) + $2::int - 1) / $2::int)::int AS "totalPages" FROM matching)
     SELECT ${columns}, totals."totalPages" FROM matching r ${joins} CROSS JOIN totals
     ORDER BY r.created_at DESC,r.id DESC LIMIT $2 OFFSET
       (SELECT (least($3::bigint, "totalPages") - 1) * $2::int FROM totals)`,
    [options.value, pageSize, page],
  );
  const totalPages = rows[0]?.totalPages ?? 1;
  return { items: rows, page: Math.min(page, totalPages), totalPages };
}

export function listOwnCorrections(userId: string, page: number) {
  return listCorrections<Correction>(page, { filter: "r.user_id=$1", value: userId });
}

export function listAdminCorrections(page: number, status: CorrectionStatus) {
  return listCorrections<AdminCorrection>(page, { filter: "r.status=$1", value: status, admin: true });
}

export async function submitCorrection(userId: string, itemId: string, input: {
  field: CorrectionField;
  proposedValue: string;
  reason: string;
  evidenceUrl: string | null;
}) {
  const { rows: [result] } = await database().query<{ found: boolean; unchanged: boolean; inserted: boolean }>(
    `WITH item AS (
       SELECT i.id, i.name, ${catalogValue("$4")} AS original_value
       FROM catalog_items i WHERE i.id=$3 FOR SHARE OF i
     ), inserted AS (
       INSERT INTO correction_requests(id,user_id,item_id,item_name,field,original_value,proposed_value,reason,evidence_url)
       SELECT $1,$2,id,name,$4,original_value,$5::text,$6,$7 FROM item WHERE original_value<>$8
       ON CONFLICT (user_id,item_id,field) WHERE status='pending' AND item_id IS NOT NULL DO NOTHING
       RETURNING id
     )
     SELECT EXISTS (SELECT 1 FROM item) AS found,
       EXISTS (SELECT 1 FROM item WHERE original_value=$8) AS unchanged,
       EXISTS (SELECT 1 FROM inserted) AS inserted`,
    [randomUUID(), userId, itemId, input.field, input.proposedValue, input.reason, input.evidenceUrl,
      correctionComparisonValue(input.field, input.proposedValue)],
  );
  if (!result.found) return "missing";
  if (result.unchanged) return "unchanged";
  return result.inserted ? "submitted" : "duplicate";
}

export async function reviewCorrection(requestId: string, adminId: string, status: "applied" | "rejected", note: string | null) {
  return transaction(async client => {
    let appliedValue: string | null = null;
    if (status === "applied") {
      // Lock the catalog row until the value shown in the review history is saved.
      const { rows: [entry] } = await client.query<{
        field: CorrectionField; originalValue: string; proposedValue: string; currentValue: string;
      }>(
        `SELECT r.field, r.original_value AS "originalValue", r.proposed_value AS "proposedValue",
           ${catalogValue("r.field")} AS "currentValue"
         FROM correction_requests r JOIN catalog_items i ON i.id=r.item_id
         WHERE r.id=$1 AND r.status='pending' FOR SHARE OF i`, [requestId],
      );
      if (!entry || entry.currentValue === entry.originalValue) return "unavailable";
      if (!note && !matchesCorrectionValue(entry.field, entry.proposedValue, entry.currentValue)) return "note-required";
      appliedValue = entry.currentValue;
    }

    const { rowCount } = await client.query(
      `UPDATE correction_requests SET status=$3, review_note=$4, reviewed_by=$2, reviewed_at=now(), applied_value=$5
       WHERE id=$1 AND status='pending'`, [requestId, adminId, status, note, appliedValue],
    );
    return rowCount ? "saved" : "unavailable";
  });
}
