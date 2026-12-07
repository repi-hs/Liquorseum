import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import sharp from "sharp";

const base = process.env.TEST_BASE_URL || "http://127.0.0.1:3000";
assert.equal(new URL(base).hostname, "127.0.0.1", "HTTP smoke tests run against the local application only");
assert.equal(process.env.ALLOW_LOCAL_HTTP_TESTS, "1", "Set ALLOW_LOCAL_HTTP_TESTS=1 to allow temporary local records");
const username = process.env.TEST_ADMIN_USERNAME || "local-admin";
const password = process.env.TEST_ADMIN_PASSWORD;
assert.ok(password, "Set TEST_ADMIN_PASSWORD to the local test administrator password");
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const prefix = `HTTP-${randomUUID()}`;
let cookie = "";
let checks = 0;
function passed(message: string) { checks++; console.log(`PASS ${message}`); }
const decode = (value: string) => value.replaceAll("&quot;", '"').replaceAll("&#x27;", "'").replaceAll("&amp;", "&").replaceAll("&lt;", "<").replaceAll("&gt;", ">");
function selectForm(html: string, marker: string): string {
  const form = html.match(/<form\b[\s\S]*?<\/form>/g)?.find(value => value.includes(marker));
  assert.ok(form, `Missing form ${marker}`);
  return form;
}
function dataFrom(form: string): FormData {
  const result = new FormData();
  for (const input of form.match(/<input\b[^>]*>/g) || []) {
    if (!input.includes('type="hidden"')) continue;
    const name = input.match(/\bname="([^"]*)"/)?.[1];
    if (name) result.set(decode(name), decode(input.match(/\bvalue="([^"]*)"/)?.[1] || ""));
  }
  return result;
}
async function request(route: string, body?: FormData, authenticated = true, origin = base): Promise<Response> {
  const response = await fetch(new URL(route, base), {
    method: body ? "POST" : "GET", body, redirect: "manual",
    headers: { ...(body ? { Origin: origin } : {}), ...(authenticated && cookie ? { Cookie: cookie } : {}) },
  });
  if (authenticated) {
    for (const value of response.headers.getSetCookie()) {
      if (value.startsWith("liquorseum_session=")) cookie = value.split(";")[0];
    }
  }
  return response;
}
async function page(route: string) { const response = await request(route); assert.equal(response.status, 200); return response.text(); }
function itemData(form: string, name: string) {
  const data = dataFrom(form);
  const fields = { name, company: "HTTP 검증 회사", alcoholContent: "40", volume: "50", remarks: "검증 후 삭제", category: "위스키", productionMethod: "싱글몰드 위스키", geographicalClassification: "스카치 위스키", bottleMaterial: "유리병" };
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}
try {
  const login = dataFrom(selectForm(await page("/login"), 'name="password"'));
  login.set("username", username); login.set("password", password);
  assert.equal((await request("/login", login)).status, 303);
  assert.ok(cookie.startsWith("liquorseum_session="));
  passed("login through the rendered Server Action form");

  const createForm = selectForm(await page("/items/new"), 'name="alcoholContent"');
  let result = await request("/items/new", itemData(createForm, prefix), false);
  assert.ok([303, 307].includes(result.status));
  assert.match(result.headers.get("location") || "", /\/login/);
  assert.equal((await pool.query("SELECT count(*)::int AS count FROM catalog_items WHERE name=$1", [prefix])).rows[0].count, 0);
  passed("unauthenticated direct create POST is rejected");

  result = await request("/items/new", itemData(createForm, prefix), true, "https://invalid.example");
  assert.ok(result.status >= 400);
  assert.equal((await pool.query("SELECT count(*)::int AS count FROM catalog_items WHERE name=$1", [prefix])).rows[0].count, 0);
  passed("cross-origin Server Action POST is rejected");

  const create = itemData(createForm, prefix);
  const image = await sharp({ create: { width: 64, height: 64, channels: 3, background: "white" } }).png().toBuffer();
  create.set("photos", new File([new Uint8Array(image)], "test.png", { type: "image/png" }));
  result = await request("/items/new", create);
  assert.equal(result.status, 303);
  const row = (await pool.query("SELECT id FROM catalog_items WHERE name=$1", [prefix])).rows[0];
  assert.ok(row?.id);
  const photo = (await pool.query("SELECT id, original_key FROM item_photos WHERE item_id=$1", [row.id])).rows[0];
  assert.ok(photo?.id);
  assert.equal((await request(`/media/${photo.original_key}`)).status, 200);
  passed("authenticated create with a real image and media response");

  const editRoute = `/items/${row.id}/edit`;
  const editForm = selectForm(await page(editRoute), 'name="alcoholContent"');
  result = await request(editRoute, itemData(editForm, `${prefix}-edited`));
  assert.equal(result.status, 303);
  assert.equal((await pool.query("SELECT name FROM catalog_items WHERE id=$1", [row.id])).rows[0].name, `${prefix}-edited`);
  assert.equal((await pool.query("SELECT id FROM item_photos WHERE item_id=$1", [row.id])).rows[0].id, photo.id);
  passed("authenticated update preserves photos when no replacement is uploaded");

  const stale = itemData(editForm, prefix);
  stale.set("volume", "75");
  stale.set("photos", new File([new Uint8Array(image)], "stale.png", { type: "image/png" }));
  stale.set("photoOrder", "[null]");
  result = await request(editRoute, stale);
  assert.equal(result.status, 200);
  const conflictHtml = await result.text();
  assert.ok(conflictHtml.includes("이 항목에 새로운 변경 사항이 있어 지금 입력한 내용을 저장하지 못했습니다."));
  assert.ok(conflictHtml.includes("최신 내용 보기"));
  const returnedForm = selectForm(conflictHtml, 'name="alcoholContent"');
  assert.equal(dataFrom(returnedForm).get("editVersion"), stale.get("editVersion"));
  assert.match(returnedForm, /<input\b(?=[^>]*\bname="volume")(?=[^>]*\bvalue="75")[^>]*>/);
  assert.deepEqual((await pool.query("SELECT name,volume FROM catalog_items WHERE id=$1", [row.id])).rows[0], { name: `${prefix}-edited`, volume: 50 });
  assert.deepEqual((await pool.query("SELECT id FROM item_photos WHERE item_id=$1", [row.id])).rows, [{ id: photo.id }]);
  passed("stale edit preserves the draft and cannot replace newer fields or photos");

  const unversioned = itemData(editForm, prefix);
  unversioned.delete("editVersion");
  assert.equal((await request(editRoute, unversioned)).status, 200);
  assert.equal((await pool.query("SELECT name FROM catalog_items WHERE id=$1", [row.id])).rows[0].name, `${prefix}-edited`);
  passed("a form without its original edit version cannot update an item");

  const latestEditForm = selectForm(await page(editRoute), 'name="alcoholContent"');
  const missingPhotoOrder = itemData(latestEditForm, `${prefix}-missing-photo-order`);
  missingPhotoOrder.append("photos", new File([new Uint8Array(image)], "extra.png", { type: "image/png" }));
  result = await request(editRoute, missingPhotoOrder);
  assert.equal(result.status, 200);
  assert.match(await result.text(), /사진 목록을 확인할 수 없습니다/);
  assert.equal((await pool.query("SELECT name FROM catalog_items WHERE id=$1", [row.id])).rows[0].name, `${prefix}-edited`);
  assert.deepEqual((await pool.query("SELECT id FROM item_photos WHERE item_id=$1", [row.id])).rows, [{ id: photo.id }]);
  assert.equal((await request(`/media/${photo.original_key}`)).status, 200);
  passed("a photo added by the default HTML form cannot replace existing photos without an explicit order");

  const replace = itemData(latestEditForm, `${prefix}-edited`);
  const replacementImage = await sharp({ create: { width: 120, height: 60, channels: 3, background: "#335577" } }).png().toBuffer();
  replace.append("photos", new File([new Uint8Array(replacementImage)], "front.png", { type: "image/png" }));
  replace.append("photos", new File([new Uint8Array(image)], "back.png", { type: "image/png" }));
  replace.set("photoOrder", "[null,null]");
  result = await request(editRoute, replace);
  assert.equal(result.status, 303);
  const replacements = (await pool.query("SELECT id, original_key, thumbnail_key, detail_key FROM item_photos WHERE item_id=$1 ORDER BY position", [row.id])).rows;
  assert.equal(replacements.length, 2);
  assert.ok(replacements.every(replacement => replacement.id !== photo.id));
  assert.equal((await request(`/media/${photo.original_key}`)).status, 404);
  for (const replacement of replacements) {
    for (const key of [replacement.original_key, replacement.thumbnail_key, replacement.detail_key]) {
      assert.equal((await request(`/media/${key}`)).status, 200);
    }
  }
  passed("replacement through the edit form installs all new photos and removes the old photo");

  const failedReplace = itemData(selectForm(await page(editRoute), 'name="alcoholContent"'), `${prefix}-invalid-replacement`);
  failedReplace.append("photos", new File([new Uint8Array(image)], "valid.png", { type: "image/png" }));
  failedReplace.append("photos", new File(["not image content"], "invalid.png", { type: "image/png" }));
  failedReplace.set("photoOrder", "[null,null]");
  result = await request(editRoute, failedReplace);
  assert.equal(result.status, 200);
  assert.equal((await pool.query("SELECT name FROM catalog_items WHERE id=$1", [row.id])).rows[0].name, `${prefix}-edited`);
  assert.deepEqual((await pool.query("SELECT id FROM item_photos WHERE item_id=$1 ORDER BY position", [row.id])).rows.map(value => value.id), replacements.map(value => value.id));
  for (const replacement of replacements) assert.equal((await request(`/media/${replacement.original_key}`)).status, 200);
  passed("failed multi-photo replacement preserves the previous item and every photo");

  const zeroFile = itemData(selectForm(await page(editRoute), 'name="alcoholContent"'), `${prefix}-empty-file`);
  zeroFile.set("photos", new File([], "empty.png", { type: "image/png" }));
  zeroFile.set("photoOrder", "[null]");
  result = await request(editRoute, zeroFile);
  assert.equal(result.status, 200);
  assert.equal((await pool.query("SELECT name FROM catalog_items WHERE id=$1", [row.id])).rows[0].name, `${prefix}-edited`);
  passed("selected empty image is rejected without changing the item");

  const home = await page("/");
  const beforeCount = (await pool.query("SELECT count(*)::int AS count FROM catalog_items")).rows[0].count;
  const wrongDelete = dataFrom(selectForm(home, 'name="confirmation"'));
  wrongDelete.set("confirmation", "wrong");
  result = await request("/", wrongDelete);
  assert.equal(result.status, 303);
  assert.match(result.headers.get("location") || "", /confirmation-invalid/);
  assert.equal((await pool.query("SELECT count(*)::int AS count FROM catalog_items")).rows[0].count, beforeCount);
  passed("wrong full-deletion confirmation leaves records intact");

  result = await request(editRoute, dataFrom(selectForm(await page(editRoute), "해당 미니어처 삭제")));
  assert.equal(result.status, 303);
  assert.equal((await pool.query("SELECT count(*)::int AS count FROM catalog_items WHERE id=$1", [row.id])).rows[0].count, 0);
  assert.equal((await request(`/media/${photo.original_key}`)).status, 404);
  for (const replacement of replacements) assert.equal((await request(`/media/${replacement.original_key}`)).status, 404);
  passed("authenticated delete removes its record and media");

  const previousCookie = cookie;
  result = await request("/", dataFrom(selectForm(await page("/"), "Logout")));
  assert.equal(result.status, 303);
  cookie = previousCookie;
  result = await request("/items/new", itemData(createForm, `${prefix}-logged-out`));
  assert.ok([303, 307].includes(result.status));
  assert.match(result.headers.get("location") || "", /\/login/);
  passed("logout invalidates the old session cookie");
  console.log(`${checks} HTTP checks passed`);
} finally {
  const { removeItem } = await import("../src/lib/catalog");
  const { database } = await import("../src/lib/db");
  const { rows } = await pool.query("SELECT id FROM catalog_items WHERE starts_with(name,$1)", [prefix]);
  for (const row of rows) await removeItem(row.id);
  await database().end();
  await pool.end();
}
