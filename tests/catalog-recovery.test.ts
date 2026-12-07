import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
import { basename } from "node:path";
import test, { type TestContext } from "node:test";

const input = {
  name: "Photo recovery", company: "Fixture", alcoholContent: 40, volume: 50, remarks: "",
  category: "위스키", productionMethod: "", geographicalClassification: "", bottleMaterial: "",
};
function preparedPhoto(id: string) {
  return {
    id, originalType: "image/png",
    originalKey: `${id}-original.png`,
    thumbnailKey: `${id}-thumbnail.webp`,
    detailKey: `${id}-detail.webp`,
  };
}
const photo = preparedPhoto("118c9d0d-dcc0-4e46-9421-23a1ef926a67");
const oldPhoto = preparedPhoto("9f191b69-3290-4098-8c03-77a95f677cde");
const replacements = [photo, preparedPhoto("a5b15da2-e011-4ea5-9679-bfcb26b575ae")];
const edit = { id: "50a606df-01ce-4c06-b16f-cfbdab351899", version: "1" };
const replacementEdit = { ...edit, photoOrder: [null, null] };
const editTransactionId = "741";
const commitError = new Error("COMMIT response lost");
const lockSql = "SELECT pg_advisory_xact_lock(14050601)";
type MockQuery = (sql: string, parameters?: unknown[]) => Promise<{ rows: unknown[]; rowCount?: number }>;

function mockCatalogClients(t: TestContext, ...queries: MockQuery[]) {
  const databaseOverride = globalThis as typeof globalThis & { liquorseumPool?: unknown };
  const previousPool = databaseOverride.liquorseumPool;
  const previousUrl = process.env.DATABASE_URL;
  const unlink = t.mock.method(fs, "unlink", async () => {});
  syncBuiltinESMExports();
  t.after(() => {
    unlink.mock.restore();
    syncBuiltinESMExports();
    if (previousPool === undefined) delete databaseOverride.liquorseumPool;
    else databaseOverride.liquorseumPool = previousPool;
    if (previousUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = previousUrl;
  });
  process.env.DATABASE_URL = "mock-only";
  databaseOverride.liquorseumPool = {
    async connect() {
      const query = queries.shift();
      assert.ok(query);
      return { query, release() {} };
    },
  };
  return unlink;
}

async function loseReplacementCommitResponse(sql: string) {
  if (sql.includes("UPDATE catalog_items")) return { rows: [{ transactionId: editTransactionId }], rowCount: 1 };
  if (sql.includes("FROM item_photos") && sql.includes("original_key")) return { rows: [oldPhoto] };
  if (sql === "COMMIT") throw commitError;
  return { rows: [] };
}

function assertCleanedPhotos(unlink: ReturnType<typeof mockCatalogClients>, expected: (typeof photo)[]) {
  const removed = unlink.mock.calls.map(call => basename(String(call.arguments[0])));
  const keys = expected.flatMap(entry => [entry.originalKey, entry.thumbnailKey, entry.detailKey]);
  assert.deepEqual(removed.sort(), keys.sort());
}

test("a committed replacement cleans only the old files even if a later edit removed the new photos", async t => {
  const { saveItem } = await import("../src/lib/catalog");
  const lockRequested = Promise.withResolvers<void>();
  const commitVisible = Promise.withResolvers<void>();
  let statusRead = false;
  const unlink = mockCatalogClients(t, loseReplacementCommitResponse, async (sql, parameters) => {
    if (sql === lockSql) {
      lockRequested.resolve();
      await commitVisible.promise;
    }
    if (sql.includes("pg_xact_status")) {
      assert.deepEqual(parameters, [editTransactionId]);
      statusRead = true;
      return { rows: [{ status: "committed" }] };
    }
    return { rows: [] };
  });

  const save = saveItem(input, replacements, replacementEdit);
  try {
    await Promise.race([lockRequested.promise, save.then(() => assert.fail("Save completed before recovery waited for the lock"))]);
    assert.equal(statusRead, false);
    assertCleanedPhotos(unlink, []);
  } finally {
    commitVisible.resolve();
  }
  assert.equal(await save, edit.id);
  assert.equal(statusRead, true);
  assertCleanedPhotos(unlink, [oldPhoto]);
});

test("a committed edit with no uploads cleans only the removed photo after a lost response", async t => {
  const { saveItem } = await import("../src/lib/catalog");
  const saved: unknown[] = [];
  const unlink = mockCatalogClients(t, async (sql, parameters) => {
    if (sql.includes("FROM item_photos") && sql.includes("original_key")) return { rows: [oldPhoto, photo] };
    if (sql.includes("INSERT INTO item_photos")) saved.push(parameters?.[0]);
    return loseReplacementCommitResponse(sql);
  }, async sql => ({ rows: sql.includes("pg_xact_status") ? [{ status: "committed" }] : [] }));

  assert.equal(await saveItem(input, [], { ...edit, photoOrder: [photo.id] }), edit.id);
  assert.deepEqual(saved, [photo.id]);
  assertCleanedPhotos(unlink, [oldPhoto]);
});

for (const outcome of ["aborted", "in progress", "expired", "unavailable"]) {
  test(`replacement with ${outcome} transaction status preserves the appropriate files`, async t => {
    const { saveItem, ItemEditUnconfirmed } = await import("../src/lib/catalog");
    let checkedTransaction: unknown;
    const unlink = mockCatalogClients(t, loseReplacementCommitResponse, async (sql, parameters) => {
      if (sql.includes("pg_xact_status")) {
        checkedTransaction = parameters?.[0];
        if (outcome === "unavailable") throw new Error("Database unavailable");
        return { rows: [{ status: outcome === "expired" ? null : outcome }] };
      }
      return { rows: [] };
    });
    if (outcome !== "aborted") t.mock.method(console, "error", () => {});
    const save = saveItem(input, replacements, replacementEdit);
    if (outcome === "aborted") {
      await assert.rejects(save, error => error === commitError);
      assertCleanedPhotos(unlink, replacements);
    } else {
      await assert.rejects(save, ItemEditUnconfirmed);
      assertCleanedPhotos(unlink, []);
    }
    assert.equal(checkedTransaction, editTransactionId);
  });
}

test("a failed second photo insert reports its original error and cleans only the unused uploads", async t => {
  const { saveItem } = await import("../src/lib/catalog");
  const insertError = new Error("Photo insert failed");
  let statusLookups = 0;
  const unlink = mockCatalogClients(t, async (sql, parameters) => {
    if (sql.includes("INSERT INTO item_photos") && parameters?.[0] === replacements[1].id) throw insertError;
    return loseReplacementCommitResponse(sql);
  }, async sql => {
    if (sql.includes("pg_xact_status")) statusLookups++;
    return { rows: [] };
  });
  await assert.rejects(saveItem(input, replacements, replacementEdit), error => error === insertError);
  assert.equal(statusLookups, 0);
  assertCleanedPhotos(unlink, replacements);
});

for (const scenario of [
  { name: "confirmed creation keeps its photos and returns its original id", photos: [photo], outcome: "created" },
  { name: "confirmed creation without photos returns its original id", photos: [], outcome: "created" },
  { name: "rolled-back creation reports failure and cleans its photos", photos: [photo], outcome: "absent" },
  { name: "unconfirmed creation preserves its photos and reports an unknown outcome", photos: [photo], outcome: "unknown" },
]) {
  test(scenario.name, async t => {
    const { saveItem, ItemCreationUnconfirmed } = await import("../src/lib/catalog");
    let insertedId: string | undefined;
    const recoveryQueries: string[] = [];
    const lookupSql = "SELECT 1 FROM catalog_items WHERE id=$1";
    const unlink = mockCatalogClients(t, async (sql, parameters) => {
      if (sql.includes("INSERT INTO catalog_items")) insertedId = String(parameters?.[0]);
      if (sql === "COMMIT") throw commitError;
      return { rows: [] };
    }, async (sql, parameters) => {
      recoveryQueries.push(sql);
      if (sql === lookupSql) {
        assert.ok(insertedId);
        assert.deepEqual(parameters, [insertedId]);
        if (scenario.outcome === "unknown") throw new Error("Database unavailable");
        return { rows: [], rowCount: scenario.outcome === "created" ? 1 : 0 };
      }
      return { rows: [] };
    });
    if (scenario.outcome === "unknown") t.mock.method(console, "error", () => {});
    const save = saveItem(input, scenario.photos);
    if (scenario.outcome === "created") assert.equal(await save, insertedId);
    else if (scenario.outcome === "unknown") await assert.rejects(save, ItemCreationUnconfirmed);
    else await assert.rejects(save, error => error === commitError);
    assert.deepEqual(recoveryQueries.slice(0, 4), ["BEGIN", "SET TRANSACTION ISOLATION LEVEL READ COMMITTED", lockSql, lookupSql]);
    assert.equal(unlink.mock.callCount(), scenario.outcome === "absent" ? 3 : 0);
  });
}

test("a rejected catalog insert cannot be recovered as a successful creation", async t => {
  const { saveItem } = await import("../src/lib/catalog");
  const insertError = new Error("duplicate key");
  const unlink = mockCatalogClients(t, async sql => {
    if (sql.includes("INSERT INTO catalog_items")) throw insertError;
    return { rows: [] };
  });
  await assert.rejects(saveItem(input, []), error => error === insertError);
  assert.equal(unlink.mock.callCount(), 0);
});
