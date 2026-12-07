import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { request as httpRequest } from "node:http";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { setTimeout } from "node:timers/promises";
import bcrypt from "bcryptjs";
import { Pool } from "pg";
import sharp from "sharp";

assert.ok(process.env.TEST_DATABASE_URL, "TEST_DATABASE_URL is required");
const url = new URL(process.env.TEST_DATABASE_URL);
assert.match(url.pathname, /_test$/, "Use a dedicated *_test database");
const schema = `admin_http_${randomUUID().replaceAll("-", "")}`;
const control = new Pool({ connectionString: url.toString() });
const uploads = await mkdtemp(path.join(os.tmpdir(), "liquorseum-admin-http-"));
await control.query(`CREATE SCHEMA ${schema}`);
url.searchParams.set("options", `-csearch_path=${schema}`);
const db = new Pool({ connectionString: url.toString() });
const base = "http://127.0.0.1:3002";
const password = randomBytes(24).toString("base64url");
const userId = randomUUID();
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
async function request(route: string, data?: FormData, extraHeaders: Record<string, string> = {}, localAddress = "127.0.0.1") {
  const input = new Request(new URL(route, base), {
    method: data ? "POST" : "GET", body: data, redirect: "manual",
    headers: { ...(data ? { Origin: base } : {}), ...(cookie ? { Cookie: cookie } : {}), ...extraHeaders },
  });
  const body = data ? Buffer.from(await input.arrayBuffer()) : undefined;
  const response = await new Promise<Response>((resolve, reject) => {
    const outgoing = httpRequest(input.url, {
      method: input.method, headers: Object.fromEntries(input.headers), localAddress,
    }, incoming => {
      const chunks: Buffer[] = [];
      incoming.on("data", chunk => chunks.push(Buffer.from(chunk)));
      incoming.on("error", reject);
      incoming.on("end", () => {
        const responseHeaders = new Headers();
        for (let index = 0; index < incoming.rawHeaders.length; index += 2) {
          responseHeaders.append(incoming.rawHeaders[index], incoming.rawHeaders[index + 1]);
        }
        resolve(new Response(Buffer.concat(chunks), { status: incoming.statusCode, headers: responseHeaders }));
      });
    });
    outgoing.on("error", reject);
    outgoing.setTimeout(15000, () => outgoing.destroy(new Error("HTTP check timed out")));
    outgoing.end(body);
  });
  for (const value of response.headers.getSetCookie()) {
    if (value.startsWith("liquorseum_session=")) cookie = value.split(";")[0];
  }
  return response;
}
async function login(username = "isolated-admin", submittedPassword = password, returnTo = "/") {
  cookie = "";
  const route = `/login?returnTo=${encodeURIComponent(returnTo)}`;
  const data = formData(await (await request(route)).text(), 'name="password"');
  data.set("username", username);
  data.set("password", submittedPassword);
  return request(route, data);
}
function signupData(html: string, username: string, submittedPassword = password, confirmation = submittedPassword) {
  const data = formData(html, 'name="passwordConfirm"');
  data.set("username", username);
  data.set("password", submittedPassword);
  data.set("passwordConfirm", confirmation);
  return data;
}
try {
  await db.query(await readFile(new URL("../db/schema.sql", import.meta.url), "utf8"));
  await db.query("INSERT INTO app_users(id,username,password_hash,active,is_admin) VALUES ($1,$2,$3,true,true)", [userId, "isolated-admin", await bcrypt.hash(password, 12)]);
  server = spawn(process.execPath, ["scripts/server.mjs", "--port", "3002", ...(development ? ["--dev"] : [])], {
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
  assert.equal((await login()).status, 303);
  const initialAdminCookie = cookie;
  let home = await (await request("/")).text();
  const create = formData(home, "실험 항목 추가");
  for (const invalid of ["0", "51", "1.5", ""]) {
    create.set("count", invalid);
    assert.equal((await request("/", create)).headers.get("location"), "/?error=test-count-invalid");
  }
  create.set("count", "2");
  assert.equal((await request("/", create)).headers.get("location"), "/?notice=test-created-2");
  const items = (await db.query("SELECT id,name FROM catalog_items ORDER BY sort_order")).rows;
  assert.equal(items.length, 2);
  assert.notEqual(items[0].name, items[1].name);
  assert.ok(items.every(item => item.name.startsWith("실험 항목 #")));
  const photos = (await db.query("SELECT original_key,thumbnail_key,detail_key FROM item_photos")).rows;
  assert.equal(photos.length, 2);
  for (const photo of photos) {
    const original = await sharp(await readFile(path.join(uploads, photo.original_key))).metadata();
    assert.deepEqual([original.width, original.height, original.format], [1024, 1024, "png"]);
    assert.equal((await request(`/media/${photo.thumbnail_key}`)).status, 200);
    assert.equal((await request(`/media/${photo.detail_key}`)).status, 200);
  }
  passed("invalid counts create nothing and one batch produces two unique items and full image variants");

  const newItem = formData(await (await request("/items/new")).text(), 'name="name"');
  const editRoute = `/items/${items[0].id}/edit`;
  const editHtml = await (await request(editRoute)).text();
  const updateItem = formData(editHtml, 'name="name"');
  const deleteItem = formData(editHtml, "해당 미니어처 삭제");
  const removeAll = formData(home, 'name="confirmation"');
  removeAll.set("confirmation", "DELETE ALL");

  await db.query("UPDATE app_users SET active=false WHERE id=$1", [userId]);
  let response = await request("/", create);
  assert.equal(response.status, 303);
  assert.match(response.headers.get("location") || "", /\/login/);
  assert.equal((await db.query("SELECT count(*)::int AS count FROM catalog_items")).rows[0].count, 2);
  assert.equal((await login()).status, 200);
  passed("inactive administrator loses action permission and cannot log in");

  await db.query("UPDATE app_users SET active=true,is_admin=false WHERE id=$1", [userId]);
  cookie = initialAdminCookie;
  response = await request("/", create);
  assert.equal(response.status, 303);
  assert.equal(response.headers.get("location"), "/?error=forbidden");
  assert.equal((await db.query("SELECT count(*)::int AS count FROM catalog_items")).rows[0].count, 2);
  assert.equal((await login()).status, 303);
  assert.doesNotMatch(await (await request("/")).text(), /href="\/items\/new"|id="admin-tools-panel"/);
  passed("demoted administrator can log in as a member but loses administrator permission");

  cookie = "";
  const signupHtml = await (await request("/signup")).text();
  assert.match(signupHtml, /회원가입/);
  const initialUsers = (await db.query("SELECT count(*)::int AS count FROM app_users")).rows[0].count;
  for (const [username, submittedPassword, confirmation] of [
    ["ab", password, password],
    ["invalid name", password, password],
    ["a".repeat(31), password, password],
    ["short_password", "short", "short"],
    ["long_password", "가".repeat(25), "가".repeat(25)],
    ["mismatch", password, `${password}x`],
  ]) {
    response = await request("/signup", signupData(signupHtml, username, submittedPassword, confirmation));
    assert.equal(response.status, 200);
    const html = await response.text();
    assert.match(html, /role="alert"/);
    assert.ok(!html.includes(`value="${submittedPassword}"`), "Signup errors must not return a password input value");
  }
  assert.equal((await db.query("SELECT count(*)::int AS count FROM app_users")).rows[0].count, initialUsers);
  passed("server rejects invalid IDs, short and excessive UTF-8 passwords, and mismatched confirmation");

  const memberName = "mvp_member";
  const signup = signupData(signupHtml, memberName);
  signup.set("is_admin", "true");
  signup.set("active", "false");
  response = await request("/signup", signup);
  assert.equal(response.status, 303);
  assert.equal(response.headers.get("location"), "/login?notice=signed-up");
  const member = (await db.query("SELECT id,active,is_admin,password_hash FROM app_users WHERE username=$1", [memberName])).rows[0];
  assert.ok(member);
  assert.equal(member.active, true);
  assert.equal(member.is_admin, false);
  assert.notEqual(member.password_hash, password);
  assert.equal(await bcrypt.compare(password, member.password_hash), true);
  assert.equal((await db.query("SELECT count(*)::int AS count FROM app_sessions WHERE user_id=$1", [member.id])).rows[0].count, 0);
  passed("signup stores a hashed password and fixes member permissions despite submitted role fields");

  response = await request("/signup", signupData(signupHtml, memberName));
  assert.equal(response.status, 200);
  assert.match(await response.text(), /role="alert"/);
  const concurrent = await Promise.all([
    request("/signup", signupData(signupHtml, "concurrent_member")),
    request("/signup", signupData(signupHtml, "concurrent_member")),
  ]);
  assert.deepEqual(concurrent.map(result => result.status).sort(), [200, 303]);
  assert.equal((await db.query("SELECT count(*)::int AS count FROM app_users WHERE username=$1", ["concurrent_member"])).rows[0].count, 1);
  passed("duplicate and concurrent signup attempts create only one account per ID");

  // Four valid submissions above plus six duplicates consume the ten slots.
  for (let attempt = 0; attempt < 6; attempt++) {
    response = await request("/signup", signupData(signupHtml, memberName));
    assert.equal(response.status, 200);
    assert.match(await response.text(), /이미 사용 중인 아이디/);
  }
  response = await request("/signup", signupData(signupHtml, "over_limit"));
  assert.equal(response.status, 200);
  assert.match(await response.text(), /가입 요청이 많습니다/);
  assert.equal((await db.query("SELECT count(*)::int AS count FROM app_users WHERE username='over_limit'")).rows[0].count, 0);
  passed("the eleventh valid signup is blocked and duplicate IDs consume this IP's quota");

  response = await request("/signup", signupData(signupHtml, "another_ip_member"), {}, "127.0.0.2");
  assert.equal(response.status, 303);
  assert.equal(response.headers.get("location"), "/login?notice=signed-up");
  passed("a different actual connection IP can sign up while the first IP is exhausted");

  await db.query(await readFile(new URL("../db/schema.sql", import.meta.url), "utf8"));
  response = await request("/signup", signupData(signupHtml, "changed_client"), {
    Cookie: "liquorseum_session=" + "a".repeat(64),
    "X-Forwarded-For": "198.51.100.1", "X-Real-IP": "198.51.100.2",
    Forwarded: "for=198.51.100.3",
    "X-Liquorseum-Client-IP": "127.0.0.2",
    "X-Liquorseum-Client-IP-Signature": "a".repeat(64),
  });
  assert.equal(response.status, 200);
  assert.match(await response.text(), /가입 요청이 많습니다/);
  passed("schema initialization and changed IDs, cookies or forwarded IP headers cannot reset the quota");

  await db.query("UPDATE signup_ip_attempts SET window_started=now()-interval '61 seconds'");
  const usersBeforeBurst = (await db.query("SELECT count(*)::int AS count FROM app_users")).rows[0].count;
  const burst = await Promise.all(Array.from({ length: 12 }, (_, index) =>
    request("/signup", signupData(signupHtml, `burst_member_${index}`), {
      "X-Forwarded-For": `198.51.100.${index + 1}`,
    }),
  ));
  assert.equal(burst.filter(result => result.status === 303).length, 10);
  assert.equal(burst.filter(result => result.status === 200).length, 2);
  for (const denied of burst.filter(result => result.status === 200)) {
    assert.match(await denied.text(), /가입 요청이 많습니다/);
  }
  assert.equal((await db.query("SELECT count(*)::int AS count FROM app_users")).rows[0].count, usersBeforeBurst + 10);
  passed("a new time window admits exactly ten concurrent signups with distinct IDs and rejects the rest");

  await db.query("ALTER TABLE signup_ip_attempts RENAME TO signup_ip_attempts_unavailable");
  try {
    response = await request("/signup", signupData(signupHtml, "limiter_failure"));
    assert.equal(response.status, 200);
    assert.match(await response.text(), /회원가입 중 오류가 발생했습니다/);
    assert.equal((await db.query("SELECT count(*)::int AS count FROM app_users WHERE username='limiter_failure'")).rows[0].count, 0);
  } finally {
    await db.query("ALTER TABLE signup_ip_attempts_unavailable RENAME TO signup_ip_attempts");
  }
  passed("an unavailable limiter fails closed without creating an account");

  response = await login(memberName, password, "/items/new");
  assert.equal(response.status, 303);
  assert.equal(response.headers.get("location"), "/?notice=logged-in");
  home = await (await request("/")).text();
  assert.match(home, /mvp_member/);
  assert.match(home, /Logout/);
  assert.doesNotMatch(home, /href="\/items\/new"|id="admin-tools-panel"/);
  for (const route of ["/login?returnTo=%2Fitems%2Fnew", "/signup"]) {
    response = await request(route);
    assert.equal(response.status, 307);
    assert.equal(response.headers.get("location"), "/");
  }
  passed("member login displays the account and redirects authentication pages without an administrator loop");

  for (const route of ["/items/new", editRoute]) {
    response = await request(route);
    assert.equal(response.status, 307);
    assert.equal(response.headers.get("location"), "/?error=forbidden");
  }
  for (const [route, data] of [
    ["/", create], ["/", removeAll], ["/items/new", newItem], [editRoute, updateItem], [editRoute, deleteItem],
  ] as const) {
    response = await request(route, data);
    assert.equal(response.status, 303);
    assert.equal(response.headers.get("location"), "/?error=forbidden");
  }
  assert.deepEqual((await db.query("SELECT id,name FROM catalog_items ORDER BY sort_order")).rows, items);
  assert.equal((await db.query("SELECT count(*)::int AS count FROM item_photos")).rows[0].count, 2);
  passed("members cannot open management pages or invoke any of the five administrator mutation actions");

  const memberCookie = cookie;
  const logout = formData(home, "Logout");
  response = await request("/", logout);
  assert.equal(response.status, 303);
  assert.equal(response.headers.get("location"), "/?notice=logged-out");
  assert.equal((await db.query("SELECT count(*)::int AS count FROM app_sessions WHERE user_id=$1", [member.id])).rows[0].count, 0);
  cookie = memberCookie;
  assert.doesNotMatch(await (await request("/")).text(), /Logout/);
  assert.equal((await login(memberName, `${password}wrong`)).status, 200);
  passed("logout revokes the stored session and wrong passwords are rejected");

  assert.equal((await login(memberName)).status, 303);
  await db.query("UPDATE app_sessions SET expires_at=now()-interval '1 second' WHERE user_id=$1", [member.id]);
  assert.doesNotMatch(await (await request("/")).text(), /Logout/);
  assert.equal((await login(memberName)).status, 303);
  await db.query("UPDATE app_users SET active=false WHERE id=$1", [member.id]);
  assert.doesNotMatch(await (await request("/")).text(), /Logout/);
  assert.equal((await login(memberName)).status, 200);
  passed("expired sessions and disabled member accounts cannot authenticate");

  await db.query("UPDATE app_users SET is_admin=true WHERE id=$1", [userId]);
  response = await login("isolated-admin", password, editRoute);
  assert.equal(response.status, 303);
  assert.equal(response.headers.get("location"), `${editRoute}?notice=logged-in`);
  response = await request("/", removeAll);
  assert.equal(response.status, 303);
  assert.match(response.headers.get("location") || "", /all-deleted/);
  assert.equal((await db.query("SELECT count(*)::int AS count FROM catalog_items")).rows[0].count, 0);
  assert.equal((await db.query("SELECT count(*)::int AS count FROM item_photos")).rows[0].count, 0);
  assert.deepEqual(await readdir(uploads), []);
  passed("correct DELETE ALL removes all isolated items, photo records and files");
  console.log(`${checks} isolated account and admin HTTP checks passed`);
} finally {
  if (server && server.exitCode === null) {
    const exited = new Promise<void>(resolve => server!.once("exit", () => resolve()));
    server.kill();
    await exited;
  }
  await db.end();
  await control.query(`DROP SCHEMA ${schema} CASCADE`);
  await control.end();
  assert.ok(uploads.startsWith(path.join(os.tmpdir(), "liquorseum-admin-http-")));
  await rm(uploads, { recursive: true });
}
