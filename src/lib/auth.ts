import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import bcrypt from "bcryptjs";
import { database, transaction } from "./db";
import { safeReturnTo } from "./validation";
import { verifiedClientIp } from "./request-ip";

const cookieName = "liquorseum_session";
const sessionSeconds = 7 * 24 * 60 * 60;
const hash = (value: string) => createHash("sha256").update(value).digest("hex");

export async function getUser(): Promise<{ id: string; username: string; isAdmin: boolean } | null> {
  const token = (await cookies()).get(cookieName)?.value;
  if (!token || !/^[0-9a-f]{64}$/.test(token)) return null;
  const { rows } = await database().query(
    `SELECT u.id, u.username, u.is_admin AS "isAdmin" FROM app_sessions s JOIN app_users u ON u.id=s.user_id
     WHERE s.token_hash=$1 AND s.expires_at>now() AND u.active`, [hash(token)],
  );
  return rows[0] || null;
}

export async function getAdmin(): Promise<{ id: string; username: string } | null> {
  const user = await getUser();
  return user?.isAdmin ? { id: user.id, username: user.username } : null;
}

export async function requireAdmin(returnTo = "/") {
  const user = await getUser();
  if (!user) redirect(`/login?returnTo=${encodeURIComponent(safeReturnTo(returnTo))}`);
  if (!user.isAdmin) redirect("/?error=forbidden");
  return { id: user.id, username: user.username };
}

// Reserves one of ten signup slots for the verified connection IP per 60-second window.
// Zero means reserved; otherwise the result is the number of seconds to wait.
export async function reserveSignupAttempt(): Promise<number> {
  const clientIp = verifiedClientIp(await headers(), process.env.LIQUORSEUM_REQUEST_IP_KEY);
  const clientIpHash = hash(clientIp);
  await database().query("DELETE FROM signup_ip_attempts WHERE window_started < statement_timestamp()-interval '1 day'");
  const result = await database().query(
    `INSERT INTO signup_ip_attempts(client_ip_hash,attempts,window_started)
     VALUES ($1,1,statement_timestamp())
     ON CONFLICT (client_ip_hash) DO UPDATE SET
       attempts = CASE WHEN signup_ip_attempts.window_started <= statement_timestamp()-interval '60 seconds'
         THEN 1 ELSE signup_ip_attempts.attempts+1 END,
       window_started = CASE WHEN signup_ip_attempts.window_started <= statement_timestamp()-interval '60 seconds'
         THEN statement_timestamp() ELSE signup_ip_attempts.window_started END
     WHERE signup_ip_attempts.window_started <= statement_timestamp()-interval '60 seconds'
       OR signup_ip_attempts.attempts < 10
     RETURNING client_ip_hash`, [clientIpHash],
  );
  if (result.rowCount) return 0;

  const { rows } = await database().query(
    `SELECT GREATEST(1,CEIL(EXTRACT(EPOCH FROM window_started+interval '60 seconds'-statement_timestamp())))::int
       AS "retryAfterSeconds" FROM signup_ip_attempts WHERE client_ip_hash=$1`, [clientIpHash],
  );
  if (!rows[0]) throw new Error("회원가입 요청 제한 상태를 확인할 수 없습니다.");
  return rows[0].retryAfterSeconds;
}

export async function signIn(username: string, password: string): Promise<boolean> {
  if (!username || username.length > 100 || !password || Buffer.byteLength(password) > 72) return false;
  const usernameHash = hash(username);
  const token = randomBytes(32).toString("hex");
  const valid = await transaction(async (client) => {
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [usernameHash]);
    await client.query("DELETE FROM login_attempts WHERE window_started < now() - interval '1 day'");
    await client.query("INSERT INTO login_attempts(username_hash) VALUES ($1) ON CONFLICT DO NOTHING", [usernameHash]);
    const { rows: attempts } = await client.query("SELECT failures, window_started FROM login_attempts WHERE username_hash=$1 FOR UPDATE", [usernameHash]);
    const elapsed = Date.now() - new Date(attempts[0].window_started).getTime();
    if (elapsed >= 15 * 60 * 1000) {
      await client.query("UPDATE login_attempts SET failures=0,window_started=now() WHERE username_hash=$1", [usernameHash]);
    } else if (attempts[0].failures >= 10) {
      return false;
    }
    const { rows } = await client.query("SELECT id,password_hash,active,is_admin FROM app_users WHERE username=$1", [username]);
    const user = rows[0];
    // A fixed work factor prevents a missing username from returning immediately.
    const dummyHash = "$2b$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxPZfYq8T3iT8oFIqfQxVt6cQyO";
    const passwordMatches = await bcrypt.compare(password, user?.password_hash || dummyHash);
    if (!user || !passwordMatches || !user.active) {
      await client.query("UPDATE login_attempts SET failures=failures+1 WHERE username_hash=$1", [usernameHash]);
      return false;
    }
    await client.query("DELETE FROM login_attempts WHERE username_hash=$1", [usernameHash]);
    await client.query("DELETE FROM app_sessions WHERE expires_at<=now()");
    const previous = (await cookies()).get(cookieName)?.value;
    if (previous) await client.query("DELETE FROM app_sessions WHERE token_hash=$1", [hash(previous)]);
    await client.query("INSERT INTO app_sessions(token_hash,user_id,expires_at) VALUES ($1,$2,now()+interval '7 days')", [hash(token), user.id]);
    return true;
  });
  if (!valid) return false;
  (await cookies()).set(cookieName, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.SESSION_SECURE === "true" || (process.env.SESSION_SECURE !== "false" && process.env.NODE_ENV === "production"),
    path: "/",
    maxAge: sessionSeconds,
  });
  return true;
}

export async function signOut(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(cookieName)?.value;
  if (token) await database().query("DELETE FROM app_sessions WHERE token_hash=$1", [hash(token)]);
  jar.delete(cookieName);
}
