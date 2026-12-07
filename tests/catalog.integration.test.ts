import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { Pool } from "pg";
import sharp from "sharp";
import type { ItemInput } from "../src/lib/types";

test("PostgreSQL catalog lifecycle, search, photo replacement and rollback", {
  skip: !process.env.TEST_DATABASE_URL,
}, async (t) => {
  const url = new URL(process.env.TEST_DATABASE_URL!);
  assert.match(url.pathname, /_test$/, "TEST_DATABASE_URL must point to a dedicated *_test database");
  const schema = `test_${randomUUID().replaceAll("-", "")}`;
  const control = new Pool({ connectionString: url.toString() });
  const directory = await mkdtemp(path.join(os.tmpdir(), "liquorseum-catalog-test-"));
  const originalDatabase = process.env.DATABASE_URL;
  const originalUploads = process.env.UPLOAD_DIR;
  await control.query(`CREATE SCHEMA ${schema}`);
  url.searchParams.set("options", `-csearch_path=${schema}`);
  process.env.DATABASE_URL = url.toString();
  process.env.UPLOAD_DIR = directory;
  const { database } = await import("../src/lib/db");
  const { getItem, getCategoryCounts, listItems, listWishedItems, saveItem, removeItem, removeAllItems, ItemEditConflict } = await import("../src/lib/catalog");
  const { PhotoValidationError, preparePhotos, readPhoto } = await import("../src/lib/storage");
  const input: ItemInput = {
    name: "테스트 항목", company: "테스트 회사", alcoholContent: 40.125,
    volume: 50, remarks: "사진 교체 검증", category: "위스키", productionMethod: "싱글몰드 위스키",
    geographicalClassification: "스카치 위스키", bottleMaterial: "유리병",
  };
  const png = await sharp({ create: { width: 48, height: 48, channels: 3, background: "white" } }).png().toBuffer();
  const upload = () => new File([new Uint8Array(png)], "photo.png", { type: "image/png" });
  try {
    await database().query(await readFile(new URL("../db/schema.sql", import.meta.url), "utf8"));
    assert.equal((await listItems()).total, 0);
    const ids: string[] = [];
    for (let index = 0; index < 41; index++) {
      ids.push(await saveItem({ ...input, name: `항목 ${index}`, company: index < 12 ? "SuNtOrY" : "다른 회사" }, []));
    }
    const home = await listItems({ limit: 40 });
    assert.equal(home.items.length, 40);
    assert.equal(home.items[0].id, ids[40]);
    assert.ok(home.items.every(item => item.id !== ids[0]));
    assert.equal((await getCategoryCounts())["위스키"], 41);
    assert.equal((await listItems({ category: "진" })).total, 0);
    const matching = await listItems({ search: "  suntory  ", page: 1, limit: 10 });
    assert.equal(matching.total, 12);
    assert.equal(matching.items.length, 10);
    assert.equal(matching.pageCount, 2);
    assert.equal((await listItems({ search: "suntory", page: 2 })).items.length, 2);
    assert.equal((await listItems({ page: Infinity })).page, 1);
    assert.equal((await listItems({ search: "%" })).total, 0);
    const bothId = await saveItem({ ...input, name: "Suntory", company: "Suntory" }, []);
    assert.equal((await listItems({ search: "Suntory" })).total, 13);
    assert.equal(await getItem("invalid-id"), null);

    await t.test("wishlist count and last page agree when a wish is removed during the read", async t => {
      const userId = randomUUID();
      const pool = database();
      const query = pool.query.bind(pool);
      await query("INSERT INTO app_users(id,username,password_hash) VALUES ($1,'wishlist-reader','unused')", [userId]);
      const wishedIds = ids.slice(0, 21);
      await query(
        `INSERT INTO user_wishes(user_id,item_id,created_at)
         SELECT $1, item_id, now() + position * interval '1 second'
         FROM unnest($2::uuid[]) WITH ORDINALITY AS wishes(item_id, position)`,
        [userId, wishedIds],
      );

      let removed = false;
      t.mock.method(pool, "query", async (sql: string, values: unknown[]) => {
        const result = await query(sql, values);
        if (!removed) {
          removed = true;
          await query("DELETE FROM user_wishes WHERE user_id=$1 AND item_id=$2", [userId, wishedIds[0]]);
        }
        return result;
      });
      const filters = { search: "", category: input.category, page: "2" };
      const before = await listWishedItems(userId, filters);
      assert.deepEqual([before.total, before.page, before.pageCount], [21, 2, 2]);
      assert.deepEqual(before.items.map(item => item.id), [wishedIds[0]]);
      const after = await listWishedItems(userId, filters);
      assert.deepEqual([after.total, after.page, after.pageCount], [20, 1, 1]);
      assert.deepEqual(after.items.map(item => item.id), wishedIds.slice(1).reverse());
    });

    await t.test("correction pages stay consistent while another administrator reviews a pending request", async t => {
      const { listAdminCorrections, listOwnCorrections, reviewCorrection } = await import("../src/lib/corrections");
      const pool = database();
      const query = pool.query.bind(pool);
      const member = randomUUID();
      const admin = randomUUID();
      await query(
        "INSERT INTO app_users(id,username,password_hash,is_admin) VALUES ($1,'requester','unused',false),($2,'reviewer','unused',true)",
        [member, admin],
      );
      const itemIds = ids.slice(0, 21);
      const { rows: requests } = await query<{ id: string; item_id: string }>(
        `INSERT INTO correction_requests(id,item_id,user_id,item_name,field,original_value,proposed_value,reason,created_at)
         SELECT gen_random_uuid(), item_id, $2, 'Bottle', 'company', 'Old', 'New', 'Verified', now() + position * interval '1 second'
         FROM unnest($1::uuid[]) WITH ORDINALITY AS items(item_id, position) RETURNING id, item_id`, [itemIds, member],
      );
      const oldestId = requests.find(entry => entry.item_id === itemIds[0])!.id;
      let reviewed = false;
      t.mock.method(pool, "query", async (sql: string, values: unknown[]) => {
        const result = await query(sql, values);
        if (!reviewed) {
          reviewed = true;
          assert.equal(await reviewCorrection(oldestId, admin, "rejected", "Not applicable"), "saved");
        }
        return result;
      });
      const before = await listAdminCorrections(2, "pending");
      assert.deepEqual([before.page, before.totalPages], [2, 2]);
      assert.deepEqual(before.items.map(entry => entry.id), [oldestId]);
      const after = await listAdminCorrections(2, "pending");
      assert.deepEqual([after.page, after.totalPages], [1, 1]);
      assert.deepEqual(after.items.map(entry => entry.itemId), itemIds.slice(1).reverse());
      assert.deepEqual(await listAdminCorrections(2, "applied"), { items: [], page: 1, totalPages: 1 });
      const own = await listOwnCorrections(member, Number.MAX_SAFE_INTEGER);
      assert.deepEqual([own.page, own.totalPages], [2, 2]);
      assert.deepEqual(own.items.map(entry => [entry.id, entry.status]), [[oldestId, "rejected"]]);
      assert.deepEqual(await listOwnCorrections(admin, 2), { items: [], page: 1, totalPages: 1 });
    });

    await t.test("public counts and all catalog orders across filtered pages", async () => {
      const company = "Catalog order fixture";
      const variants = [];
      for (const name of ["B", "C", "A", "B"]) {
        variants.push(await saveItem({ ...input, name, company }, []));
      }
      const [a, b, c, d] = variants;
      await saveItem({ ...input, name: "Other category", company, category: "진" }, []);
      const first = randomUUID();
      const second = randomUUID();
      await database().query(
        "INSERT INTO app_users(id,username,password_hash) VALUES ($1,'first','unused'),($2,'second','unused')",
        [first, second],
      );
      await database().query(
        "INSERT INTO user_wishes(user_id,item_id) VALUES ($1,$3),($2,$3),($1,$4),($2,$4),($2,$5)",
        [first, second, a, c, d],
      );
      await database().query(
        "INSERT INTO user_collections(user_id,item_id) VALUES ($1,$3),($1,$4),($2,$4),($1,$5),($2,$5)",
        [first, second, a, b, d],
      );
      const filters = { search: company, category: input.category };
      const expectedOrders = {
        recent: [d, c, b, a],
        oldest: [a, b, c, d],
        "name-asc": [c, d, a, b],
        "name-desc": [b, d, a, c],
        "wish-desc": [c, a, d, b],
        "wish-asc": [b, d, c, a],
        "collection-desc": [d, b, a, c],
        "collection-asc": [c, a, d, b],
      };
      for (const [sort, expectedIds] of Object.entries(expectedOrders)) {
        const result = await Promise.all([1, 2].map(page => listItems({ ...filters, sort, page, limit: 2 })));
        assert.ok(result.every(page => page.total === 4 && page.pageCount === 2), sort);
        assert.deepEqual(result.flatMap(page => page.items.map(item => item.id)), expectedIds, sort);
      }
      const guest = await listItems(filters);
      assert.deepEqual(guest.items.map(item => item.id), expectedOrders.recent);
      assert.ok(guest.items.every(item => !item.isWished && !item.isCollected));
      assert.deepEqual((await listItems({ ...filters, sort: "unknown" })).items, guest.items);
      const own = await listItems({ ...filters, viewerId: first, sort: "oldest" });
      assert.deepEqual(own.items.map(item => [item.wishCount, item.collectionCount, item.isWished, item.isCollected]), [
        [2, 1, true, true], [0, 2, false, true], [2, 0, true, false], [1, 2, false, true],
      ]);
      for (const item of own.items) {
        const detail = await getItem(item.id, first);
        assert.ok(detail);
        assert.deepEqual([detail.wishCount, detail.collectionCount, detail.isWished, detail.isCollected],
          [item.wishCount, item.collectionCount, item.isWished, item.isCollected]);
      }
      const anonymous = await getItem(a);
      assert.ok(anonymous);
      assert.deepEqual([anonymous.wishCount, anonymous.collectionCount, anonymous.isWished, anonymous.isCollected],
        [2, 1, false, false]);

      const neither = await saveItem({ ...input, company }, []);
      const viewerFilters = { ...filters, viewerId: first };
      const unwished = await listItems({ ...viewerFilters, excludeWished: true, sort: "wish-desc" });
      assert.deepEqual(unwished.items.map(item => item.id), [d, neither, b]);
      const uncollected = await listItems({ ...viewerFilters, excludeCollected: true });
      assert.deepEqual(uncollected.items.map(item => item.id), [neither, c]);
      const secondViewer = await listItems({ ...filters, viewerId: second, excludeCollected: true });
      assert.deepEqual(secondViewer.items.map(item => item.id), [neither, c, a]);
      const both = { excludeWished: true, excludeCollected: true };
      const remaining = await listItems({ ...viewerFilters, ...both, limit: 1, page: 4 });
      assert.deepEqual([remaining.total, remaining.pageCount, remaining.page], [1, 1, 1]);
      assert.deepEqual(remaining.items.map(item => item.id), [neither]);
      assert.equal((await listItems({ ...filters, ...both })).total, 5);
    });

    const initialPhotos = await preparePhotos([upload(), upload()]);
    const photoItem = await saveItem(input, initialPhotos);
    const original = await getItem(photoItem);
    assert.ok(original);
    assert.equal(original.photos.length, 2);
    const edit = { id: photoItem, version: original.editVersion };
    const saves = await Promise.allSettled([saveItem({ ...input, volume: 55 }, [], edit), saveItem({ ...input, volume: 55 }, [], edit)]);
    assert.equal(saves.filter(save => save.status === "fulfilled").length, 1);
    assert.ok(saves.some(save => save.status === "rejected" && save.reason instanceof ItemEditConflict));
    assert.equal((await getItem(photoItem))?.photos[0].id, initialPhotos[0].id);
    assert.equal((await getItem(photoItem))?.volume, 55);
    const updated = await getItem(photoItem);
    assert.ok(updated);
    const unordered = await preparePhotos([upload()]);
    await assert.rejects(saveItem(input, unordered, { id: photoItem, version: updated.editVersion }), PhotoValidationError);
    assert.deepEqual(await getItem(photoItem), updated);
    for (const photo of initialPhotos) assert.ok((await readPhoto(photo.originalKey)).length);
    await assert.rejects(readPhoto(unordered[0].originalKey), { code: "ENOENT" });

    const replacement = await preparePhotos([upload()]);
    await saveItem(input, replacement, { id: photoItem, version: updated.editVersion, photoOrder: [null] });
    assert.equal((await getItem(photoItem))?.photos.length, 1);
    assert.equal((await getItem(photoItem))?.photos[0].id, replacement[0].id);
    await assert.rejects(readPhoto(initialPhotos[0].originalKey), { code: "ENOENT" });

    const failedPhotos = await preparePhotos([upload()]);
    const replaced = await getItem(photoItem);
    assert.ok(replaced);
    await assert.rejects(saveItem({ ...input, alcoholContent: 101 }, failedPhotos, { id: photoItem, version: replaced.editVersion, photoOrder: [null] }));
    assert.equal((await getItem(photoItem))?.photos[0].id, replacement[0].id);
    assert.equal((await getItem(photoItem))?.alcoholContent, input.alcoholContent);
    await assert.rejects(readPhoto(failedPhotos[0].originalKey), { code: "ENOENT" });
    assert.ok((await readPhoto(replacement[0].originalKey)).length);

    await t.test("individual photo changes preserve retained files and set the public representative", async () => {
      const readItem = async () => {
        const item = await getItem(photoItem);
        assert.ok(item);
        return item;
      };
      const front = replacement[0];
      const added = await preparePhotos([upload(), upload()]);
      const [side, back] = added;
      await saveItem(input, added, { id: photoItem, version: replaced.editVersion, photoOrder: [null, front.id, null] });
      const mixed = await readItem();
      assert.deepEqual(mixed.photos.map(photo => photo.id), [side.id, front.id, back.id]);
      assert.ok((await readPhoto(front.originalKey)).length);

      const foreignPhotos = await preparePhotos([upload()]);
      const foreign = await saveItem({ ...input, name: "다른 항목 사진" }, foreignPhotos);
      await assert.rejects(saveItem(input, [], { id: photoItem, version: mixed.editVersion, photoOrder: [foreignPhotos[0].id] }), PhotoValidationError);
      assert.deepEqual((await readItem()).photos, mixed.photos);
      await removeItem(foreign);

      await saveItem(input, [], { id: photoItem, version: mixed.editVersion, photoOrder: [back.id, front.id] });
      const edited = await readItem();
      assert.deepEqual(edited.photos.map(photo => photo.id), [back.id, front.id]);
      const { items } = await listItems({ search: input.name });
      assert.equal(items.find(item => item.id === photoItem)?.photos[0].id, back.id);
      await assert.rejects(readPhoto(side.originalKey), { code: "ENOENT" });
      assert.ok((await readPhoto(front.originalKey)).length);
      assert.ok((await readPhoto(back.originalKey)).length);

      await saveItem(input, [], { id: photoItem, version: edited.editVersion, photoOrder: [] });
      assert.deepEqual((await readItem()).photos, []);
      await assert.rejects(readPhoto(front.originalKey), { code: "ENOENT" });
      await assert.rejects(readPhoto(back.originalKey), { code: "ENOENT" });
    });

    await removeItem(photoItem);
    assert.equal(await getItem(photoItem), null);
    assert.deepEqual(await readdir(directory), []);
    assert.ok(await getItem(bothId));
    await removeAllItems();
    assert.equal((await listItems()).total, 0);
  } finally {
    await database().end();
    await control.query(`DROP SCHEMA ${schema} CASCADE`);
    await control.end();
    if (originalDatabase === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = originalDatabase;
    if (originalUploads === undefined) delete process.env.UPLOAD_DIR;
    else process.env.UPLOAD_DIR = originalUploads;
    assert.ok(directory.startsWith(path.join(os.tmpdir(), "liquorseum-catalog-test-")));
    await rm(directory, { recursive: true });
  }
});
