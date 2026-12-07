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
const url = new URL(process.env.TEST_DATABASE_URL);
assert.match(url.pathname, /_test$/, "Use a dedicated *_test database");
const schema = `collection_http_${randomUUID().replaceAll("-", "")}`;
const control = new Pool({ connectionString: url.toString() });
const uploads = await mkdtemp(path.join(os.tmpdir(), "liquorseum-collection-http-"));
await control.query(`CREATE SCHEMA ${schema}`);
url.searchParams.set("options", `-csearch_path=${schema}`);
const db = new Pool({ connectionString: url.toString() });
const base = "http://127.0.0.1:3004";
const password = randomBytes(24).toString("base64url");
const firstUser = randomUUID();
const secondUser = randomUUID();
const adminUser = randomUUID();
const development = process.env.TEST_SERVER_MODE === "development";
let cookie = "";
let server: ReturnType<typeof spawn> | undefined;
let checks = 0;
function passed(message: string) { checks++; console.log(`PASS ${message}`); }
const decode = (value: string) => value.replaceAll("&quot;", '"').replaceAll("&#x27;", "'").replaceAll("&amp;", "&");
function formData(html: string, marker: string) {
  const form = html.match(/<form\b[\s\S]*?<\/form>/g)?.find(value => value.includes(marker));
  assert.ok(form, `Missing form ${marker}`);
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
    method: data ? "POST" : "GET", body: data, redirect: "manual",
    headers: { ...(data ? { Origin: base } : {}), ...(cookie ? { Cookie: cookie } : {}) },
    signal: AbortSignal.timeout(30000),
  });
  for (const value of response.headers.getSetCookie()) {
    if (value.startsWith("liquorseum_session=")) cookie = value.split(";")[0];
  }
  return response;
}
async function login(username: string, returnTo = "/") {
  cookie = "";
  const route = `/login?returnTo=${encodeURIComponent(returnTo)}`;
  const data = formData(await (await request(route)).text(), 'name="password"');
  data.set("username", username);
  data.set("password", password);
  return request(route, data);
}
async function collectionData(id: string, collected: boolean) {
  const data = formData(await (await request(`/items/${id}`)).text(), 'name="collected"');
  data.set("itemId", id);
  data.set("collected", collected ? "1" : "0");
  return data;
}
async function count(userId: string, itemId?: string) {
  const result = await db.query(
    "SELECT count(*)::int AS count FROM user_collections WHERE user_id=$1 AND ($2::uuid IS NULL OR item_id=$2)",
    [userId, itemId || null],
  );
  return result.rows[0].count as number;
}
function itemLinks(html: string) {
  return [...html.matchAll(/href="\/items\/([0-9a-f-]{36})"/g)].map(match => match[1]);
}
function expectLogin(response: Response, returnTo: string, status: number) {
  assert.equal(response.status, status);
  assert.equal(response.headers.get("location"), `/login?returnTo=${encodeURIComponent(returnTo)}`);
}
try {
  await db.query(await readFile(new URL("../db/schema.sql", import.meta.url), "utf8"));
  const passwordHash = await bcrypt.hash(password, 12);
  for (const [id, username, isAdmin] of [
    [firstUser, "collector_one", false], [secondUser, "collector_two", false], [adminUser, "collection-admin", true],
  ]) {
    await db.query("INSERT INTO app_users(id,username,password_hash,active,is_admin) VALUES ($1,$2,$3,true,$4)", [id, username, passwordHash, isAdmin]);
  }
  const ids = Array.from({ length: 24 }, () => randomUUID());
  for (const [index, id] of ids.entries()) {
    await db.query(
      `INSERT INTO catalog_items(id,name,company,alcohol_content,category,production_method,geographical_classification,bottle_material)
       VALUES ($1,$2,'Collection Test',40,'위스키','싱글몰드 위스키','스카치 위스키','유리병')`,
      [id, `collection_item_${index}`],
    );
  }
  server = spawn(process.execPath, ["scripts/server.mjs", "--port", "3004", ...(development ? ["--dev"] : [])], {
    cwd: process.cwd(), windowsHide: true, stdio: ["ignore", "pipe", "pipe"],
    env: { ...process.env, NODE_ENV: development ? "development" : "production", DATABASE_URL: url.toString(), UPLOAD_DIR: uploads, SESSION_SECURE: "false" },
  });
  let serverFailure = "";
  server.stdout?.on("data", () => undefined);
  server.stderr?.on("data", data => { serverFailure += String(data).slice(0, 1000); });
  server.on("error", error => { serverFailure = error.message; });
  for (let attempt = 0; attempt < 60; attempt++) {
    if (server.exitCode !== null) throw new Error(`Isolated server exited: ${serverFailure}`);
    try { if ((await request("/login")).status === 200) break; } catch {}
    if (attempt === 59) throw new Error("Isolated server did not start");
    await setTimeout(250);
  }

  expectLogin(await request("/collection"), "/collection", 307);
  assert.doesNotMatch(await (await request("/")).text(), /소장 중/);
  const route = `/items/${ids[0]}`;
  let response = await login("collector_one", "/collection");
  assert.equal(response.status, 303);
  assert.equal(response.headers.get("location"), "/collection?notice=logged-in");
  assert.deepEqual(itemLinks(await (await request("/collection")).text()), []);
  response = await request(`/login?returnTo=${encodeURIComponent(route)}`);
  assert.equal(response.status, 307);
  assert.equal(response.headers.get("location"), route);
  passed("private collection requires login and member login returns to the requested collection or detail");

  const add = await collectionData(ids[0], true);
  add.set("userId", secondUser);
  add.set("user_id", secondUser);
  response = await request(route, add);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("location"), null);
  assert.match(await response.text(), /aria-pressed="true"/);
  assert.equal(await count(firstUser, ids[0]), 1);
  assert.equal(await count(secondUser), 0);
  assert.match(await (await request(route)).text(), /소장 해제/);
  assert.match(await (await request("/")).text(), /소장 중/);
  assert.match(await (await request("/search?search=collection_item_0")).text(), /소장 중/);
  assert.deepEqual(itemLinks(await (await request("/collection")).text()), [ids[0]]);
  passed("collecting uses the authenticated owner despite forged fields and updates detail, home, search and own list");

  const duplicate = await Promise.all(Array.from({ length: 4 }, () => request(route, add)));
  assert.ok(duplicate.every(result => result.status === 200));
  assert.equal(await count(firstUser, ids[0]), 1);
  passed("replayed and concurrent adds produce one ownership row");

  assert.equal((await login("collector_two", route)).headers.get("location"), `${route}?notice=logged-in`);
  assert.doesNotMatch(await (await request("/")).text(), /소장 중/);
  const otherMemberSearch = await (await request("/search?search=collection_item_0")).text();
  assert.doesNotMatch(otherMemberSearch, /소장 중/);
  assert.match(otherMemberSearch, /title="소장 1명"/);
  assert.equal(formData(await (await request(route)).text(), 'name="collected"').get("collected"), "1");
  assert.deepEqual(itemLinks(await (await request(`/collection?userId=${firstUser}&user_id=${firstUser}`)).text()), []);
  const forgedRemoval = await collectionData(ids[0], false);
  forgedRemoval.set("userId", firstUser);
  assert.equal((await request(route, forgedRemoval)).status, 200);
  assert.equal(await count(firstUser, ids[0]), 1);
  assert.equal((await request(`/items/${ids[1]}`, await collectionData(ids[1], true))).status, 200);
  assert.deepEqual(itemLinks(await (await request(`/collection?userId=${firstUser}`)).text()), [ids[1]]);
  passed("another member cannot read or remove the first member's ownership through query or form owner fields");

  assert.equal((await login("collector_one")).status, 303);
  const remove = await collectionData(ids[0], false);
  for (let attempt = 0; attempt < 2; attempt++) {
    response = await request(route, remove);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("location"), null);
    assert.match(await response.text(), /aria-pressed="false"/);
  }
  assert.equal(await count(firstUser), 0);
  assert.equal(await count(secondUser, ids[1]), 1);
  assert.doesNotMatch(await (await request("/")).text(), /소장 중/);
  const searchAfterRemoval = await (await request("/search?search=collection_item_0")).text();
  assert.doesNotMatch(searchAfterRemoval, /소장 중/);
  assert.match(searchAfterRemoval, /title="소장 0명"/);
  assert.match(await (await request(route)).text(), /소장 등록/);
  passed("remove and replayed remove affect only the current member and clear all own indicators");

  for (const [itemId, collected] of [["not-a-uuid", "1"], [ids[0], "unexpected"], [randomUUID(), "1"]]) {
    const invalid = await collectionData(ids[0], true);
    invalid.set("itemId", itemId);
    invalid.set("collected", collected);
    response = await request(route, invalid);
    assert.equal(response.status, 200);
    assert.match(await response.text(), /role="alert"/);
    assert.equal(await count(firstUser), 0);
  }
  const deleted = await collectionData(ids[23], true);
  await db.query("DELETE FROM catalog_items WHERE id=$1", [ids[23]]);
  response = await request(route, deleted);
  assert.equal(response.status, 200);
  assert.match(await response.text(), /role="alert"/);
  assert.equal(await count(firstUser), 0);
  passed("invalid desired state, invalid IDs and missing or deleted items fail without creating ownership");

  cookie = "";
  expectLogin(await request(route, add), route, 303);
  assert.equal(await count(firstUser), 0);
  assert.equal((await login("collector_one")).status, 303);
  await db.query("UPDATE app_sessions SET expires_at=now()-interval '1 second' WHERE user_id=$1", [firstUser]);
  expectLogin(await request(route, add), route, 303);
  expectLogin(await request("/collection"), "/collection", 307);
  assert.equal((await login("collector_one")).status, 303);
  await db.query("UPDATE app_users SET active=false WHERE id=$1", [firstUser]);
  expectLogin(await request(route, add), route, 303);
  expectLogin(await request("/collection"), "/collection", 307);
  assert.equal(await count(firstUser), 0);
  await db.query("UPDATE app_users SET active=true WHERE id=$1", [firstUser]);
  passed("anonymous, expired and disabled sessions cannot read private collection or mutate it");

  assert.equal((await login("collection-admin", "/collection")).status, 303);
  assert.deepEqual(itemLinks(await (await request(`/collection?userId=${secondUser}`)).text()), []);
  assert.equal((await request(route, await collectionData(ids[0], true))).status, 200);
  assert.equal(await count(adminUser, ids[0]), 1);
  assert.equal(await count(secondUser, ids[1]), 1);
  const logout = formData(await (await request("/")).text(), "Logout");
  assert.equal((await request("/", logout)).status, 303);
  expectLogin(await request("/collection"), "/collection", 307);
  passed("administrators have their own private collection and logout removes access");

  const firstIds = ids.slice(0, 21);
  for (const id of firstIds) await db.query("INSERT INTO user_collections(user_id,item_id) VALUES ($1,$2)", [firstUser, id]);
  assert.equal((await login("collector_one", "/collection")).status, 303);
  const pageOne = itemLinks(await (await request("/collection")).text());
  const pageTwo = itemLinks(await (await request("/collection?page=2")).text());
  assert.equal(pageOne.length, 20);
  assert.equal(pageTwo.length, 1);
  assert.deepEqual(new Set([...pageOne, ...pageTwo]), new Set(firstIds));
  assert.deepEqual(itemLinks(await (await request("/collection?page=-1")).text()), pageOne);
  assert.deepEqual(itemLinks(await (await request("/collection?page=999")).text()), pageTwo);
  passed("private collection pagination returns exactly the owner's rows without missing or duplicating entries");

  await db.query("UPDATE catalog_items SET company=$1", ["MVP & Co"]);
  await db.query("UPDATE catalog_items SET category='진' WHERE id=$1", [ids[22]]);
  await db.query("INSERT INTO user_collections(user_id,item_id) VALUES ($1,$2)", [secondUser, ids[22]]);
  const query = new URLSearchParams({ search: "  mVp &  ", category: "위스키" });
  const publicPages = [];
  for (const page of [1, 2, 3]) {
    const html = await (await request(`/search?${query}&sort=collection-desc&page=${page}`)).text();
    publicPages.push(itemLinks(html));
    const links = [...html.matchAll(/href="(\/search\?[^\"]+)"/g)].map(match => new URL(decode(match[1]), base));
    const pagination = links.filter(link => link.searchParams.has("page"));
    assert.ok(pagination.length);
    assert.ok(pagination.every(link => link.searchParams.get("search") === "mVp &" && link.searchParams.get("category") === "위스키"));
    assert.ok(pagination.every(link => link.searchParams.get("sort") === "collection-desc"));
    assert.match(html.replaceAll("<!-- -->", ""), /총\s*22\s*종/);
    const searchForm = html.match(/<form\b[^>]*action="\/search"[^>]*>[\s\S]*?<\/form>/g)?.find(form => form.includes('name="search"') && form.includes('type="search"'));
    assert.ok(searchForm);
    assert.match(searchForm, /name="search"/);
    assert.doesNotMatch(searchForm, /<select\b|<button\b/);
    assert.match(searchForm, /name="category"/);
    assert.match(searchForm, /name="sort"/);
    const gin = links.find(link => link.searchParams.get("category") === "진");
    assert.ok(gin);
    assert.equal(gin.searchParams.get("sort"), "collection-desc");
    assert.equal(gin.searchParams.get("search"), "mVp &");
    assert.equal(gin.searchParams.has("page"), false);
  }
  assert.deepEqual(publicPages.map(items => items.length), [10, 10, 2]);
  assert.deepEqual(publicPages.flat(), [ids[1], ids[0], ...ids.slice(2, 21).reverse(), ids[21]]);
  assert.deepEqual(itemLinks(await (await request("/search?search=MVP&category=" + encodeURIComponent("진"))).text()), [ids[22]]);
  assert.deepEqual(itemLinks(await (await request("/search?search=collection_item_0&category=" + encodeURIComponent("진"))).text()), []);
  assert.deepEqual(itemLinks(await (await request("/search?search=%25&category=" + encodeURIComponent("위스키"))).text()), []);
  assert.deepEqual(itemLinks(await (await request("/search?search=collection_item_0&search=ignored&category=" + encodeURIComponent("위스키") + "&category=ignored")).text()), [ids[0]]);
  passed("public search ranks all matches and preserves search, category and order across navigation");

  const ownHtml = await (await request(`/collection?${query}&userId=${secondUser}`)).text();
  assert.match(ownHtml.replaceAll("<!-- -->", ""), /검색 결과 21개/);
  assert.match(ownHtml, /action="\/collection"/);
  assert.match(ownHtml, /href="\/collection"[^>]*>조건 초기화/);
  assert.doesNotMatch(ownHtml, /<option[^>]*value="진"/);
  assert.match(ownHtml.replaceAll("<!-- -->", ""), /<option[^>]*value="위스키"[^>]*>위스키 \(21\)/);
  const nextUrl = [...ownHtml.matchAll(/href="(\/collection\?[^\"]+)"/g)]
    .map(match => new URL(decode(match[1]), base)).find(link => link.searchParams.get("page") === "2");
  assert.ok(nextUrl);
  assert.equal(nextUrl.searchParams.get("search"), "mVp &");
  assert.equal(nextUrl.searchParams.get("category"), "위스키");
  assert.equal(nextUrl.searchParams.has("userId"), false);
  assert.deepEqual(new Set([...itemLinks(ownHtml), ...itemLinks(await (await request(nextUrl.pathname + nextUrl.search)).text())]), new Set(firstIds));
  const noMatch = await (await request("/collection?search=MVP&category=" + encodeURIComponent("진"))).text();
  assert.deepEqual(itemLinks(noMatch), []);
  assert.match(noMatch, /조건에 맞는 소장품이 없습니다/);
  assert.doesNotMatch(noMatch, /아직 등록한 소장품이 없습니다/);
  const narrower = await (await request("/collection?search=collection_item_1&category=" + encodeURIComponent("위스키") + "&page=999")).text();
  assert.equal(itemLinks(narrower).length, 11);
  assert.deepEqual(itemLinks(await (await request("/collection?search=%27%20OR%201%3D1--")).text()), []);
  assert.equal((await login("collector_two")).status, 303);
  const secondHtml = await (await request(`/collection?${query}&userId=${firstUser}`)).text();
  assert.deepEqual(itemLinks(secondHtml), [ids[1]]);
  assert.match(secondHtml, /<option[^>]*value="진"/);
  cookie = "";
  expectLogin(await request(`/collection?${query}`), "/collection", 307);
  await db.query("DELETE FROM user_collections WHERE user_id=$1 AND item_id=$2", [secondUser, ids[22]]);
  assert.equal((await login("collector_one")).status, 303);
  passed("private filters, category counts, empty results and pagination remain scoped to the current member even with forged owner query parameters");

  await db.query("DELETE FROM catalog_items WHERE id=$1", [ids[1]]);
  assert.equal(await count(secondUser), 0);
  assert.equal(await count(firstUser, ids[1]), 0);
  await db.query("DELETE FROM app_users WHERE id=$1", [firstUser]);
  assert.equal(await count(firstUser), 0);
  assert.equal(await count(adminUser), 1);
  expectLogin(await request("/collection"), "/collection", 307);
  passed("item and account deletion cascade ownership without touching unrelated collections");
  console.log(`${checks} isolated collection HTTP checks passed`);
} finally {
  if (server && server.exitCode === null) {
    const exited = new Promise<void>(resolve => server!.once("exit", () => resolve()));
    server.kill();
    await exited;
  }
  await db.end();
  await control.query(`DROP SCHEMA ${schema} CASCADE`);
  await control.end();
  assert.ok(uploads.startsWith(path.join(os.tmpdir(), "liquorseum-collection-http-")));
  await rm(uploads, { recursive: true });
}
