import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { setTimeout } from "node:timers/promises";
import bcrypt from "bcryptjs";
import { Pool } from "pg";

assert.ok(process.env.TEST_DATABASE_URL, "TEST_DATABASE_URL is required");
const testUrl = new URL(process.env.TEST_DATABASE_URL);
assert.match(testUrl.pathname, /_test$/, "Use a dedicated *_test database");
const schema = `wishlist_http_${randomUUID().replaceAll("-", "")}`;
const control = new Pool({ connectionString: testUrl.toString() });
testUrl.searchParams.set("options", `-csearch_path=${schema}`);
const db = new Pool({ connectionString: testUrl.toString() });
const uploads = await mkdtemp(path.join(os.tmpdir(), "liquorseum-wishlist-http-"));
const base = "http://127.0.0.1:3010";
const password = randomBytes(24).toString("base64url");
const firstUser = randomUUID();
const secondUser = randomUUID();
const adminUser = randomUUID();
const itemIds = Array.from({ length: 22 }, () => randomUUID());
const [itemId, otherItemId] = itemIds;
const detail = `/items/${itemId}`;
const development = process.env.TEST_SERVER_MODE === "development";
let cookie = "";
let server: ReturnType<typeof spawn> | undefined;
let serverClosed: Promise<void> | undefined;
let schemaCreated = false;
let checks = 0;

function passed(message: string) {
  checks++;
  console.log(`PASS ${message}`);
}

function findForm(html: string, field: string) {
  const form = html.match(/<form\b[\s\S]*?<\/form>/g)?.find(markup => markup.includes(`name="${field}"`));
  assert.ok(form, `Missing form with field ${field}`);
  return form;
}

const decode = (value: string) => value.replaceAll("&quot;", '"').replaceAll("&#x27;", "'").replaceAll("&amp;", "&");

function hiddenFields(form: string) {
  const data = new FormData();
  for (const input of form.match(/<input\b[^>]*>/g) || []) {
    if (!input.includes('type="hidden"')) continue;
    const name = input.match(/\bname="([^"]*)"/)?.[1];
    if (name) data.set(decode(name), decode(input.match(/\bvalue="([^"]*)"/)?.[1] || ""));
  }
  return data;
}

async function request(route: string, data?: FormData) {
  const response = await fetch(new URL(route, base), {
    method: data ? "POST" : "GET",
    body: data,
    redirect: "manual",
    headers: { ...(data ? { Origin: base } : {}), ...(cookie ? { Cookie: cookie } : {}) },
    signal: AbortSignal.timeout(30000),
  });
  for (const value of response.headers.getSetCookie()) {
    if (value.startsWith("liquorseum_session=")) cookie = value.split(";")[0];
  }
  return response;
}

async function page(route: string) {
  const response = await request(route);
  assert.equal(response.status, 200, route);
  return response.text();
}

async function login(username: string, returnTo = "/wishlist") {
  cookie = "";
  const route = `/login?returnTo=${encodeURIComponent(returnTo)}`;
  const data = hiddenFields(findForm(await page(route), "password"));
  data.set("username", username);
  data.set("password", password);
  const response = await request(route, data);
  assert.equal(response.status, 303);
  assert.equal(response.headers.get("location"), `${returnTo}?notice=logged-in`);
}

function expectLogin(response: Response, returnTo: string, status: number) {
  assert.equal(response.status, status);
  assert.equal(response.headers.get("location"), `/login?returnTo=${encodeURIComponent(returnTo)}`);
}

function assertWishState(html: string, wished: boolean) {
  const form = findForm(html, "wished");
  assert.match(form, wished ? /aria-label="찜 해제"/ : /aria-label="찜 등록"/);
  assert.match(form, wished ? /aria-pressed="true"/ : /aria-pressed="false"/);
  assert.equal(hiddenFields(form).get("wished"), wished ? "0" : "1");
}

function assertDetailCounts(html: string, wished: number, collected: number) {
  const article = html.match(/<article\b[\s\S]*?<\/article>/)?.[0];
  assert.ok(article);
  const visible = article.replaceAll("<!-- -->", "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  assert.match(visible, new RegExp(`찜한 사람\\s*${wished}\\s*명`));
  assert.match(visible, new RegExp(`소장한 사람\\s*${collected}\\s*명`));
}

function assertCardCounts(html: string, id: string, wished: number, collected: number) {
  const card = html.match(/<a\b[^>]*>[\s\S]*?<\/a>/g)?.find(markup => markup.includes(`href="/items/${id}"`));
  assert.ok(card);
  assert.ok(card.includes(`title="찜 ${wished}명"`));
  assert.ok(card.includes(`title="소장 ${collected}명"`));
}

function itemLinks(html: string) {
  return [...html.matchAll(/href="\/items\/([0-9a-f-]{36})"/g)].map(match => match[1]);
}

async function wishCount(userId: string, id?: string) {
  const { rows } = await db.query<{ count: number }>(
    "SELECT count(*)::int AS count FROM user_wishes WHERE user_id=$1 AND ($2::uuid IS NULL OR item_id=$2)",
    [userId, id ?? null],
  );
  return rows[0].count;
}

try {
  await control.query(`CREATE SCHEMA ${schema}`);
  schemaCreated = true;
  await db.query(await readFile(new URL("../db/schema.sql", import.meta.url), "utf8"));
  const passwordHash = await bcrypt.hash(password, 12);
  await db.query(
    `INSERT INTO app_users(id,username,password_hash,is_admin)
     VALUES ($1,'wish_member_one',$4,false),($2,'wish_member_two',$4,false),($3,'wish_admin',$4,true)`,
    [firstUser, secondUser, adminUser, passwordHash],
  );
  await db.query(
    `INSERT INTO catalog_items(id,name,company,alcohol_content,category,production_method,geographical_classification,bottle_material)
     SELECT id, 'wish_item_' || position, 'Wish Test', 40,
       CASE position WHEN 21 THEN '브랜디' WHEN 22 THEN '진' ELSE '위스키' END,
       '싱글몰드 위스키', '스카치 위스키', '유리병'
     FROM unnest($1::uuid[]) WITH ORDINALITY AS items(id, position) ORDER BY position`,
    [itemIds],
  );
  server = spawn(process.execPath, ["scripts/server.mjs", "--port", "3010", ...(development ? ["--dev"] : [])], {
    cwd: process.cwd(), windowsHide: true, stdio: ["ignore", "pipe", "pipe"],
    env: { ...process.env, NODE_ENV: development ? "development" : "production", DATABASE_URL: testUrl.toString(), UPLOAD_DIR: uploads, SESSION_SECURE: "false" },
  });
  serverClosed = new Promise(resolve => server!.once("close", () => resolve()));
  let serverFailure = "";
  server.stdout?.on("data", () => undefined);
  server.stderr?.on("data", data => { serverFailure = (serverFailure + String(data)).slice(-2000); });
  server.on("error", error => { serverFailure = error.message; });
  for (let attempt = 0; attempt < 60; attempt++) {
    if (server.exitCode !== null || server.signalCode !== null) throw new Error(`Isolated server exited: ${serverFailure}`);
    try { if ((await request("/login")).ok) break; } catch {}
    if (attempt === 59) throw new Error(`Isolated server did not start: ${serverFailure}`);
    await setTimeout(250);
  }

  expectLogin(await request("/wishlist"), "/wishlist", 307);
  const guestDetail = await page(detail);
  assertDetailCounts(guestDetail, 0, 0);
  const guestWish = guestDetail.match(/<a\b[\s\S]*?<\/a>/g)?.find(anchor => anchor.includes("/brand/wish.png"));
  assert.ok(guestWish?.includes(`href="/login?returnTo=${encodeURIComponent(detail)}"`));
  await login("wish_member_one");
  const emptyWishlist = await page("/wishlist");
  assert.deepEqual(itemLinks(emptyWishlist), []);
  assert.match(emptyWishlist, /href="\/collection"[^>]*>마이페이지<\/a>/);
  assert.match(await page("/collection"), /href="\/wishlist"[^>]*>찜 목록<\/a>/);
  passed("My Page opens collection by default and wishlist login returns to the wishlist");

  const initialDetail = await page(detail);
  assertWishState(initialDetail, false);
  const add = hiddenFields(findForm(initialDetail, "wished"));
  add.set("userId", secondUser);
  add.set("user_id", secondUser);
  const added = await request(detail, add);
  assert.equal(added.status, 200);
  assert.equal(added.headers.get("location"), null);
  const afterAdd = await added.text();
  assertWishState(afterAdd, true);
  assertDetailCounts(afterAdd, 1, 0);
  assert.equal(await wishCount(firstUser, itemId), 1);
  assert.equal(await wishCount(secondUser), 0);
  assert.deepEqual(itemLinks(await page("/wishlist")), [itemId]);
  const collect = hiddenFields(findForm(await page(detail), "collected"));
  assert.equal((await request(detail, collect)).status, 200);
  assertWishState(await page(detail), true);
  assert.deepEqual(itemLinks(await page("/collection")), [itemId]);
  const replays = await Promise.all(Array.from({ length: 4 }, () => request(detail, add)));
  assert.ok(replays.every(response => response.status === 200 && !response.headers.has("location")));
  assert.equal(await wishCount(firstUser, itemId), 1);
  passed("wishlist add is session-scoped, idempotent under concurrent replay, and coexists with collection");

  cookie = "";
  const searchPage = await page("/search?sort=wish-desc");
  const publicDetail = await page(detail);
  const homePage = await page("/");
  assert.equal(itemLinks(searchPage)[0], itemId);
  assertDetailCounts(publicDetail, 1, 1);
  assertCardCounts(searchPage, itemId, 1, 1);
  assertCardCounts(homePage, itemId, 1, 1);
  for (const html of [searchPage, publicDetail, homePage]) {
    assert.ok(!html.includes(firstUser) && !html.includes("wish_member_one"));
  }
  passed("anonymous home, full catalog and detail agree on aggregate counts without exposing the member");

  await login("wish_member_two", detail);
  assertWishState(await page(detail), false);
  assert.deepEqual(itemLinks(await page(`/wishlist?userId=${firstUser}&user_id=${firstUser}`)), []);
  const forgedRemoval = hiddenFields(findForm(await page(detail), "wished"));
  forgedRemoval.set("wished", "0");
  forgedRemoval.set("userId", firstUser);
  assert.equal((await request(detail, forgedRemoval)).status, 200);
  assert.equal(await wishCount(firstUser, itemId), 1);
  const otherDetail = `/items/${otherItemId}`;
  assert.equal((await request(otherDetail, hiddenFields(findForm(await page(otherDetail), "wished")))).status, 200);
  assert.deepEqual(itemLinks(await page("/wishlist")), [otherItemId]);
  await login("wish_admin");
  assert.deepEqual(itemLinks(await page("/wishlist")), []);
  assertWishState(await page(detail), false);
  passed("other members and administrators cannot read or change the first member's wishes");

  await login("wish_member_one");
  const remove = hiddenFields(findForm(await page(detail), "wished"));
  for (let attempt = 0; attempt < 2; attempt++) {
    const removed = await request(detail, remove);
    assert.equal(removed.status, 200);
    assert.equal(removed.headers.get("location"), null);
    const afterRemoval = await removed.text();
    assertWishState(afterRemoval, false);
    assertDetailCounts(afterRemoval, 0, 1);
  }
  assert.equal(await wishCount(firstUser), 0);
  assert.deepEqual(itemLinks(await page("/wishlist")), []);
  assert.deepEqual(itemLinks(await page("/collection")), [itemId]);
  const invalid = hiddenFields(findForm(await page(detail), "wished"));
  invalid.set("wished", "invalid");
  const badState = await request(detail, invalid);
  assert.equal(badState.status, 200);
  assert.match(await badState.text(), /role="alert"/);
  assert.equal(await wishCount(firstUser), 0);
  passed("wish removal is replay-safe, leaves collection intact, and rejects invalid state");

  cookie = "";
  expectLogin(await request(detail, add), detail, 303);
  await login("wish_member_one");
  await db.query("UPDATE app_sessions SET expires_at=now()-interval '1 second' WHERE user_id=$1", [firstUser]);
  expectLogin(await request("/wishlist"), "/wishlist", 307);
  expectLogin(await request(detail, add), detail, 303);
  assert.equal(await wishCount(firstUser), 0);
  passed("anonymous and expired sessions cannot post wishlist changes");

  await login("wish_member_one");
  const orderedIds = itemIds.slice(0, 21);
  const lastTwo = orderedIds.slice(-2).sort().reverse();
  const wishSeconds = orderedIds.map((_, index) => 2000 - Math.min(index, 19));
  await db.query(
    `INSERT INTO user_wishes(user_id,item_id,created_at)
     SELECT $1, id, to_timestamp(epoch) FROM unnest($2::uuid[], $3::double precision[]) AS wishes(id, epoch)`,
    [firstUser, orderedIds, wishSeconds],
  );
  const expected = [...orderedIds.slice(0, -2), ...lastTwo];
  const firstPage = await page("/wishlist");
  assert.match(firstPage, /href="\/wishlist\?page=2"/);
  assert.deepEqual(itemLinks(firstPage), expected.slice(0, 20));
  assert.deepEqual(itemLinks(await page("/wishlist?page=2")), expected.slice(20));
  passed("wishlist pagination sorts by wish time and breaks boundary ties deterministically");

  await db.query("INSERT INTO user_wishes(user_id,item_id) VALUES ($1,$2)", [secondUser, itemIds[21]]);
  const combined = await page(`/wishlist?${new URLSearchParams({ search: " WISH_ITEM_2 ", category: "위스키", page: "999" })}&userId=${secondUser}`);
  assert.deepEqual(itemLinks(combined), [itemIds[1], itemIds[19]]);
  assert.match(combined, /action="\/wishlist"/);
  const options = combined.match(/<select\b[^>]*name="category"[^>]*>([\s\S]*?)<\/select>/)?.[1].replaceAll("<!-- -->", "") ?? "";
  assert.match(options, /위스키 \(20\)/);
  assert.match(options, /브랜디 \(1\)/);
  assert.doesNotMatch(options, /진 \(1\)/);
  assert.match(combined, /href="\/wishlist"[^>]*>조건 초기화/);
  const noMatch = await page(`/wishlist?${new URLSearchParams({ search: "wish_item_22", category: "진" })}`);
  assert.deepEqual(itemLinks(noMatch), []);
  assert.match(noMatch, /조건에 맞는 찜 항목이 없습니다/);
  const companySearch = await page("/wishlist?search=Wish+Test");
  assert.match(companySearch, /href="\/wishlist\?search=Wish\+Test&amp;page=2"/);
  assert.deepEqual(itemLinks(await page("/wishlist?search=Wish+Test&page=2")), expected.slice(20));
  passed("wishlist combines owner-scoped search and category filters and preserves filters in page links");

  await db.query("DELETE FROM catalog_items WHERE id=$1", [itemId]);
  assert.equal(await wishCount(firstUser, itemId), 0);
  assert.equal(await wishCount(firstUser), 20);
  await db.query("DELETE FROM app_users WHERE id=$1", [firstUser]);
  assert.equal(await wishCount(firstUser), 0);
  assert.equal(await wishCount(secondUser, otherItemId), 1);
  expectLogin(await request("/wishlist"), "/wishlist", 307);
  passed("item and account deletion remove the associated wishes only");
  console.log(`${checks} isolated wishlist HTTP checks passed`);
} finally {
  if (server && server.exitCode === null && server.signalCode === null) server.kill();
  await serverClosed;
  await db.end();
  try {
    if (schemaCreated) await control.query(`DROP SCHEMA ${schema} CASCADE`);
  } finally {
    await control.end();
    assert.equal(path.dirname(uploads), path.resolve(os.tmpdir()));
    assert.ok(path.basename(uploads).startsWith("liquorseum-wishlist-http-"));
    await rm(uploads, { recursive: true, force: true });
  }
}
