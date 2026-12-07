import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { setTimeout } from "node:timers/promises";
import bcrypt from "bcryptjs";
import { Pool } from "pg";
import sharp from "sharp";

assert.ok(process.env.TEST_DATABASE_URL, "TEST_DATABASE_URL is required");
const testUrl = new URL(process.env.TEST_DATABASE_URL);
assert.match(testUrl.pathname, /_test$/, "Use a dedicated *_test database");
const schema = `corrections_http_${randomUUID().replaceAll("-", "")}`;
const control = new Pool({ connectionString: testUrl.toString() });
testUrl.searchParams.set("options", `-csearch_path=${schema}`);
const db = new Pool({ connectionString: testUrl.toString() });
const uploads = await mkdtemp(path.join(os.tmpdir(), "liquorseum-corrections-http-"));
const base = "http://127.0.0.1:3011";
const password = randomBytes(24).toString("base64url");
const memberId = randomUUID();
const otherId = randomUUID();
const adminId = randomUUID();
const itemId = randomUUID();
const detail = `/items/${itemId}`;
const submit = `${detail}/correction`;
const myRequests = "/corrections";
const adminQueue = "/admin/corrections";
const originalName = "Correction Original Bottle";
const originalCompany = "Correction Original Company";
const newCompany = "Correction Verified Company";
const proposedName = "Correction Unverified Bottle";
const firstReason = "The manufacturer page identifies the company on this release.";
const secondReason = "The retailer lists the bottle under a different name.";
const rejectionNote = "The retailer describes a different release.";
const evidenceUrl = "https://example.test/catalog/bottle?edition=1&language=en";
const development = process.env.TEST_SERVER_MODE === "development";
let cookie = "";
let server: ReturnType<typeof spawn> | undefined;
let serverClosed: Promise<void> | undefined;
let schemaCreated = false;
let checks = 0;
let serverFailure = "";

function passed(message: string) {
  checks++;
  console.log(`PASS ${message}`);
}

function decode(value: string) {
  return value.replaceAll("&quot;", '"').replaceAll("&#x27;", "'").replaceAll("&amp;", "&");
}

function formData(html: string, field: string, values: Record<string, string> = {}) {
  const form = html.match(/<form\b[\s\S]*?<\/form>/g)?.find(markup => markup.includes(`name="${field}"`));
  assert.ok(form, `Missing form with field ${field}`);
  const data = new FormData();
  for (const input of form.match(/<input\b[^>]*>/g) || []) {
    if (!input.includes('type="hidden"')) continue;
    const name = input.match(/\bname="([^"]*)"/)?.[1];
    if (name) data.append(decode(name), decode(input.match(/\bvalue="([^"]*)"/)?.[1] || ""));
  }
  for (const [name, value] of Object.entries(values)) data.set(name, value);
  return data;
}

async function request(route: string, data?: FormData) {
  const method = data ? "POST" : "GET";
  const response = await fetch(new URL(route, base), {
    method, body: data, redirect: "manual",
    headers: { ...(data ? { Origin: base } : {}), ...(cookie ? { Cookie: cookie } : {}) },
    signal: AbortSignal.timeout(30000),
  }).catch(cause => { throw new Error(`${method} ${route} failed: ${serverFailure}`, { cause }); });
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

function expectRedirect(response: Response, status: number, location: string) {
  assert.equal(response.status, status, location);
  assert.equal(response.headers.get("location"), location);
}

function loginRoute(returnTo: string) {
  return `/login?returnTo=${encodeURIComponent(returnTo)}`;
}

async function login(username: string, returnTo = myRequests, destination = returnTo) {
  cookie = "";
  const route = loginRoute(returnTo);
  expectRedirect(await request(route, formData(await page(route), "password", { username, password })),
    303, `${destination}?notice=logged-in`);
}

async function expectFormError(response: Response) {
  assert.equal(response.status, 200);
  assert.match(await response.text(), /role="alert"/);
}

function expectApplyOption(html: string, enabled: boolean) {
  const option = html.match(/<option\b[^>]*\bvalue="applied"[^>]*>/)?.[0];
  assert.ok(option, "Missing applied review option");
  assert.equal(/\bdisabled\b/.test(option), !enabled);
}

async function checkAdditionRequests(memberCookie: string, otherCookie: string, adminCookie: string) {
  const submitRoute = "/additions/new";
  const historyRoute = "/additions";
  const queueRoute = "/admin/additions";
  const proposed = { name: "Harbor Miniature", description: "Square bottle with a blue label", evidenceUrl };
  cookie = "";
  for (const route of [submitRoute, historyRoute, queueRoute]) {
    expectRedirect(await request(route), 307, loginRoute(route));
  }
  cookie = memberCookie;
  assert.ok((await page("/collection")).includes(`href="${historyRoute}"`));
  const form = await page(submitRoute);
  for (const invalid of [{ name: " " }, { description: "x".repeat(1001) }, { evidenceUrl: "mailto:review@example.test" }]) {
    await expectFormError(await request(submitRoute, formData(form, "description", { ...proposed, ...invalid })));
  }
  assert.equal((await db.query("SELECT id FROM addition_requests")).rowCount, 0);
  passed("addition pages require login and invalid submissions create no request");

  const submission = formData(form, "description", proposed);
  const requestId = submission.get("requestId");
  assert.equal(typeof requestId, "string");
  cookie = "";
  expectRedirect(await request(submitRoute, submission), 303, loginRoute(submitRoute));
  cookie = memberCookie;
  const submissions = await Promise.all([request(submitRoute, submission), request(submitRoute, submission)]);
  for (const submitted of submissions) expectRedirect(submitted, 303, `${historyRoute}?submitted=1`);
  assert.deepEqual((await db.query("SELECT id,user_id,status,item_id FROM addition_requests")).rows,
    [{ id: requestId, user_id: memberId, status: "pending", item_id: null }]);
  assert.equal((await db.query("SELECT id FROM catalog_items WHERE name=$1", [proposed.name])).rowCount, 0);
  assert.ok((await page(historyRoute)).includes(proposed.description));
  cookie = otherCookie;
  assert.ok(!(await page(historyRoute)).includes(proposed.description));
  cookie = adminCookie;
  const queue = await page(queueRoute);
  const createRoute = `/items/new?request=${requestId}`;
  assert.ok(queue.includes(`href="${createRoute}"`) && queue.includes(proposed.description));
  assert.ok(queue.includes(`href="${evidenceUrl.replaceAll("&", "&amp;")}"`));
  passed("replaying an addition submits one private request and leaves the catalog unchanged");

  const decline = formData(queue, "reviewNote", { reviewNote: "Duplicate catalog entry" });
  const registration = await page(createRoute);
  assert.match(registration, /<input\b[^>]*\bname="name"[^>]*\bvalue="Harbor Miniature"/);
  const catalogName = "Harbor Special Edition";
  const create = formData(registration, "company", {
    name: catalogName, company: "Harbor", alcoholContent: "40", volume: "50", remarks: "",
    category: "위스키", productionMethod: "싱글몰드 위스키", geographicalClassification: "스카치 위스키", bottleMaterial: "유리병",
  });
  cookie = otherCookie;
  expectRedirect(await request(queueRoute), 307, "/?error=forbidden");
  expectRedirect(await request(createRoute), 307, "/?error=forbidden");
  expectRedirect(await request(queueRoute, decline), 303, "/?error=forbidden");
  expectRedirect(await request(createRoute, create), 303, "/?error=forbidden");
  cookie = adminCookie;
  const png = await sharp({ create: { width: 24, height: 24, channels: 3, background: "white" } }).png().toBuffer();
  create.set("photos", new File([new Uint8Array(png)], "bottle.png", { type: "image/png" }));
  const approvals = await Promise.all([request(createRoute, create), request(createRoute, create)]);
  assert.ok(approvals.some(result => result.status === 303 && result.headers.get("location") === `${queueRoute}?reviewed=1`));
  assert.ok(approvals.every(result => result.status < 500));
  assert.ok(!(await page(queueRoute)).includes(proposed.description));
  assert.ok((await page(`${queueRoute}?status=approved`)).includes(proposed.description));
  assert.equal((await request(queueRoute, decline)).status, 200);
  const { rows: approved } = await db.query("SELECT status,item_id,reviewed_by FROM addition_requests WHERE id=$1", [requestId]);
  const registeredId = approved[0].item_id;
  assert.ok(registeredId);
  assert.deepEqual(approved, [{ status: "approved", item_id: registeredId, reviewed_by: adminId }]);
  assert.deepEqual((await db.query("SELECT id FROM catalog_items WHERE name=$1", [catalogName])).rows, [{ id: registeredId }]);
  const photos = await db.query("SELECT detail_key FROM item_photos WHERE item_id=$1", [registeredId]);
  assert.equal(photos.rowCount, 1);
  assert.equal((await request(`/media/${photos.rows[0].detail_key}`)).status, 200);
  assert.equal((await readdir(uploads)).length, 3);
  cookie = memberCookie;
  assert.ok((await page(historyRoute)).includes(`href="/items/${registeredId}"`));
  passed("only an administrator can publish, and concurrent approvals create one linked item and one photo set");

  const secondForm = formData(await page(submitRoute), "description", { ...proposed, description: "Round bottle", evidenceUrl: "" });
  expectRedirect(await request(submitRoute, secondForm), 303, `${historyRoute}?submitted=1`);
  const secondId = secondForm.get("requestId");
  cookie = adminCookie;
  const reject = formData(await page(queueRoute), "reviewNote", { reviewNote: "  " });
  await expectFormError(await request(queueRoute, reject));
  const note = "This design is already in the catalog";
  reject.set("reviewNote", note);
  expectRedirect(await request(queueRoute, reject), 303, `${queueRoute}?reviewed=1`);
  assert.ok((await page(`${queueRoute}?status=rejected`)).includes(note));
  assert.deepEqual((await db.query("SELECT status,item_id,review_note FROM addition_requests WHERE id=$1", [secondId])).rows,
    [{ status: "rejected", item_id: null, review_note: note }]);
  await db.query("DELETE FROM catalog_items WHERE id=$1", [registeredId]);
  cookie = memberCookie;
  const history = await page(historyRoute);
  assert.ok(history.includes(proposed.description) && history.includes(note));
  assert.ok(!history.includes(`href="/items/${registeredId}"`));
  assert.deepEqual((await db.query("SELECT status,item_id FROM addition_requests WHERE id=$1", [requestId])).rows,
    [{ status: "approved", item_id: null }]);
  passed("rejection requires a reason and a catalog deletion preserves the requester's review history");
}

try {
  await control.query(`CREATE SCHEMA ${schema}`);
  schemaCreated = true;
  await db.query(await readFile(new URL("../db/schema.sql", import.meta.url), "utf8"));
  await db.query(
    `INSERT INTO app_users(id,username,password_hash,is_admin)
     VALUES ($1,'correction_member',$4,false),($2,'correction_other',$4,false),($3,'correction_admin',$4,true)`,
    [memberId, otherId, adminId, await bcrypt.hash(password, 12)],
  );
  await db.query(
    `INSERT INTO catalog_items(id,name,company,alcohol_content,volume,category,production_method,geographical_classification,bottle_material)
     VALUES ($1,$2,$3,40,50,'위스키','싱글몰드 위스키','스카치 위스키','유리병')`,
    [itemId, originalName, originalCompany],
  );
  server = spawn(process.execPath, ["scripts/server.mjs", "--port", "3011", ...(development ? ["--dev"] : [])], {
    cwd: process.cwd(), windowsHide: true, stdio: ["ignore", "pipe", "pipe"],
    env: { ...process.env, NODE_ENV: development ? "development" : "production", DATABASE_URL: testUrl.toString(), UPLOAD_DIR: uploads, SESSION_SECURE: "false" },
  });
  serverClosed = new Promise(resolve => server!.once("close", () => resolve()));
  let output = "";
  server.stdout?.on("data", data => { output = (output + String(data)).slice(-3000); });
  server.stderr?.on("data", data => { serverFailure = (serverFailure + String(data)).slice(-3000); });
  server.on("error", error => { serverFailure = error.message; });
  for (let attempt = 0; !output.includes(`Liquorseum ready at ${base}`); attempt++) {
    if (attempt === 120 || server.exitCode !== null || server.signalCode !== null) {
      throw new Error(`Isolated server did not start: ${serverFailure}`);
    }
    await setTimeout(250);
  }

  const publicDetail = await page(detail);
  assert.ok(publicDetail.includes(`href="${submit}"`) || publicDetail.includes(`href="${loginRoute(submit)}"`));
  for (const route of [submit, myRequests, adminQueue]) {
    expectRedirect(await request(route), 307, loginRoute(route));
  }
  const uppercaseSubmit = `/items/${itemId.toUpperCase()}/correction`;
  expectRedirect(await request(uppercaseSubmit), 307, loginRoute(uppercaseSubmit));
  await login("correction_member", uppercaseSubmit, submit);
  const form = await page(submit);
  assert.ok((await page("/collection")).includes(`href="${myRequests}"`));
  passed("detail links to correction submission, protected pages require login, and My Page links to request history");

  for (const values of [
    { field: "company", evidenceUrl: "javascript:alert(1)" },
    { field: "item_id", evidenceUrl: "" },
  ]) {
    await expectFormError(await request(submit, formData(form, "field", { ...values, proposedValue: newCompany, reason: firstReason })));
  }
  assert.ok(!(await page(myRequests)).includes(firstReason));
  passed("submission rejects unsafe evidence URLs and unsupported fields");

  const submission = formData(form, "field", {
    field: "company", proposedValue: newCompany, reason: firstReason, evidenceUrl,
    userId: otherId, user_id: otherId, status: "applied",
  });
  const memberCookie = cookie;
  cookie = "";
  expectRedirect(await request(submit, submission), 303, loginRoute(submit));
  cookie = memberCookie;
  const simultaneous = await Promise.all([request(submit, submission), request(submit, submission)]);
  assert.deepEqual(simultaneous.map(response => response.status).sort(), [200, 303]);
  expectRedirect(simultaneous.find(response => response.status === 303)!, 303, `${myRequests}?submitted=1`);
  await expectFormError(simultaneous.find(response => response.status === 200)!);
  const history = await page(myRequests);
  assert.ok(history.includes(firstReason) && history.includes(newCompany));
  assert.match(history, /<span\b[^>]*>접수<\/span>/);
  const unchanged = await page(detail);
  assert.ok(unchanged.includes(originalCompany));
  assert.ok(!unchanged.includes(newCompany) && !unchanged.includes(firstReason));
  passed("submission uses the session owner, blocks duplicate pending requests, and leaves the public catalog unchanged");

  await login("correction_admin", adminQueue);
  const adminCookie = cookie;
  const pending = await page(adminQueue);
  for (const value of [firstReason, originalCompany, newCompany, "correction_member"]) assert.ok(pending.includes(value), value);
  assert.ok(pending.includes(`href="${evidenceUrl.replaceAll("&", "&amp;")}"`));
  assert.ok(pending.includes(`href="${detail}/edit"`));
  expectApplyOption(pending, false);
  const apply = formData(pending, "status", { status: "applied" });

  await login("correction_other");
  const otherCookie = cookie;
  assert.ok(!(await page(`${myRequests}?userId=${memberId}&user_id=${memberId}`)).includes(firstReason));
  expectRedirect(await request(adminQueue), 307, "/?error=forbidden");
  expectRedirect(await request(adminQueue, apply), 303, "/?error=forbidden");
  passed("another member cannot read the request or replay an administrator's review form");

  cookie = adminCookie;
  assert.ok(!(await page(myRequests)).includes(firstReason));
  assert.ok((await page(adminQueue)).includes(firstReason));
  await expectFormError(await request(adminQueue, apply));
  assert.ok((await page(adminQueue)).includes(firstReason));
  const edit = `${detail}/edit`;
  async function saveEdit(alcoholContent: string) {
    const update = formData(await page(edit), "company", {
      name: originalName, company: newCompany, alcoholContent, volume: "50", remarks: "",
      category: "위스키", productionMethod: "싱글몰드 위스키", geographicalClassification: "스카치 위스키", bottleMaterial: "유리병",
    });
    expectRedirect(await request(edit, update), 303, `${detail}?notice=updated`);
  }
  await saveEdit("40");
  expectApplyOption(await page(adminQueue), true);
  expectRedirect(await request(adminQueue, apply), 303, `${adminQueue}?reviewed=1`);
  apply.set("status", "rejected");
  apply.set("reviewNote", rejectionNote);
  // This no-JS submission uses an old form whose row is no longer present in the pending view.
  assert.equal((await request(adminQueue, apply)).status, 200);
  assert.ok(!(await page(adminQueue)).includes(firstReason));
  assert.ok((await page(`${adminQueue}?status=applied`)).includes(firstReason));
  assert.ok(!(await page(`${adminQueue}?status=rejected`)).includes(firstReason));
  assert.ok((await page(detail)).includes(newCompany));
  cookie = memberCookie;
  assert.match(await page(myRequests), /<span\b[^>]*>반영<\/span>/);
  passed("marking a request applied requires a catalog edit, and a stale review cannot change the result");

  cookie = otherCookie;
  expectRedirect(await request(submit, formData(await page(submit), "field", {
    field: "name", proposedValue: proposedName, reason: secondReason,
  })), 303, `${myRequests}?submitted=1`);
  cookie = adminCookie;
  const nextPending = await page(adminQueue);
  assert.ok(nextPending.includes(secondReason) && !nextPending.includes(firstReason));
  const reject = formData(nextPending, "status", { status: "rejected" });
  await expectFormError(await request(adminQueue, reject));
  assert.ok((await page(adminQueue)).includes(secondReason));
  reject.set("reviewNote", rejectionNote);
  expectRedirect(await request(adminQueue, reject), 303, `${adminQueue}?reviewed=1`);
  assert.ok((await page(`${adminQueue}?status=rejected`)).includes(secondReason));
  assert.ok(!(await page(`${adminQueue}?status=applied`)).includes(secondReason));
  cookie = otherCookie;
  const rejected = await page(myRequests);
  assert.match(rejected, /<span\b[^>]*>미반영<\/span>/);
  assert.ok(rejected.includes(rejectionNote) && !rejected.includes(firstReason));
  const publicAfterRejection = await page(detail);
  assert.ok(publicAfterRejection.includes(originalName) && !publicAfterRejection.includes(proposedName));
  const { rows: persisted } = await db.query(
    "SELECT user_id, item_id, field, status FROM correction_requests ORDER BY field",
  );
  assert.deepEqual(persisted, [
    { user_id: memberId, item_id: itemId, field: "company", status: "applied" },
    { user_id: otherId, item_id: itemId, field: "name", status: "rejected" },
  ]);
  passed("evidence is optional and rejection requires a note visible to the requester while leaving the catalog unchanged");

  const differingReason = "The requester proposed 43% based on a retailer listing.";
  const appliedReason = "The label on this edition shows 46%.";
  const numericForm = await page(submit);
  for (const [field, proposedValue] of [
    ["alcoholContent", "40"], ["alcoholContent", "40%"], ["alcoholContent", "040.000 %"],
    ["volume", "50ml"], ["volume", "050.0 mL"],
  ]) {
    const response = await request(submit, formData(numericForm, "field", {
      field, proposedValue, reason: "Check the displayed numeric value.",
    }));
    assert.equal(response.status, 200);
    assert.match(await response.text(), /제안 값이 현재 정보와 같습니다\./);
  }
  assert.equal((await db.query(
    "SELECT id FROM correction_requests WHERE user_id=$1 AND item_id=$2 AND field IN ('alcoholContent','volume')",
    [otherId, itemId],
  )).rowCount, 0);
  passed("equivalent alcohol and volume proposals show the unchanged message and create no request");

  expectRedirect(await request(submit, formData(numericForm, "field", {
    field: "alcoholContent", proposedValue: "43%", reason: differingReason,
  })), 303, `${myRequests}?submitted=1`);
  cookie = adminCookie;
  await saveEdit("46");
  const differingQueue = await page(adminQueue);
  expectApplyOption(differingQueue, true);
  const differing = formData(differingQueue, "status", { status: "applied", reviewNote: "  " });
  const missingReason = await request(adminQueue, differing);
  assert.equal(missingReason.status, 200);
  assert.match(await missingReason.text(), /제안과 다른 값으로 반영할 때는 사유를 입력해 주세요/);
  assert.ok((await page(adminQueue)).includes(differingReason));
  differing.set("reviewNote", appliedReason);
  expectRedirect(await request(adminQueue, differing), 303, `${adminQueue}?reviewed=1`);
  await saveEdit("47");
  assert.ok((await page(detail)).includes("47%"));
  cookie = otherCookie;
  const differingHistory = await page(myRequests);
  assert.match(differingHistory, /<dt>제안하는 값<\/dt><dd>43%<\/dd>/);
  assert.match(differingHistory, /<dt>실제 반영값<\/dt><dd>46%<\/dd>/);
  assert.match(differingHistory, /<dt>처리 사유<\/dt><dd>The label on this edition shows 46%\.<\/dd>/);
  passed("a differing actual value requires a reason, and My Page retains the value saved at review time");

  expectRedirect(await request(submit, formData(await page(submit), "field", {
    field: "alcoholContent", proposedValue: "048.000 %", reason: "Equivalent numeric notation.",
  })), 303, `${myRequests}?submitted=1`);
  cookie = adminCookie;
  await saveEdit("48");
  const matching = formData(await page(adminQueue), "status", { status: "applied" });
  expectRedirect(await request(adminQueue, matching), 303, `${adminQueue}?reviewed=1`);
  cookie = otherCookie;
  assert.match(await page(myRequests), /<dt>실제 반영값<\/dt><dd>48%<\/dd>/);
  passed("an equivalent value with a unit and extra zeroes can be applied without a reason");

  expectRedirect(await request(submit, formData(await page(submit), "field", {
    field: "volume", proposedValue: "060.0 mL", reason: "The label lists a larger volume.",
  })), 303, `${myRequests}?submitted=1`);
  assert.deepEqual((await db.query(
    "SELECT original_value, proposed_value FROM correction_requests WHERE user_id=$1 AND item_id=$2 AND field='volume' AND status='pending'",
    [otherId, itemId],
  )).rows, [{ original_value: "50", proposed_value: "060.0 mL" }]);
  passed("a changed volume can still be submitted and keeps the requester's notation");

  await db.query("DELETE FROM catalog_items WHERE id=$1", [itemId]);
  cookie = adminCookie;
  const deletedItemQueue = await page(adminQueue);
  expectApplyOption(deletedItemQueue, false);
  expectRedirect(await request(adminQueue, formData(deletedItemQueue, "status", { status: "rejected", reviewNote: "Catalog item removed." })),
    303, `${adminQueue}?reviewed=1`);
  passed("deleting the catalog item disables applying its pending request and still allows rejection");

  await checkAdditionRequests(memberCookie, otherCookie, adminCookie);
  console.log(`${checks} isolated correction and addition HTTP checks passed`);
} finally {
  if (server && server.exitCode === null && server.signalCode === null) server.kill();
  await serverClosed;
  await db.end();
  try {
    if (schemaCreated) await control.query(`DROP SCHEMA ${schema} CASCADE`);
  } finally {
    await control.end();
    assert.equal(path.dirname(uploads), path.resolve(os.tmpdir()));
    assert.ok(path.basename(uploads).startsWith("liquorseum-corrections-http-"));
    await rm(uploads, { recursive: true, force: true });
  }
}
