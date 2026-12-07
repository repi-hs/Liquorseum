import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import bcrypt from "bcryptjs";

try { process.loadEnvFile(".env.local"); } catch { /* Environment variables can be supplied by the host. */ }
if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL을 설정해 주세요.");
const pool = new Pool({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 5000 });

try {
  const command = process.argv[2];
  if (command === "init") {
    await pool.query(await readFile(new URL("../db/schema.sql", import.meta.url), "utf8"));
    console.log("신규 DB 스키마 준비 완료");
  } else if (command === "admin") {
    const username = (process.env.ADMIN_USERNAME || process.argv[3] || "").trim();
    const password = process.env.ADMIN_PASSWORD;
    if (!username || username.length > 100 || !password || password.length < 12 || Buffer.byteLength(password) > 72) {
      throw new Error("ADMIN_USERNAME과 12자 이상, UTF-8 72바이트 이하의 ADMIN_PASSWORD를 환경변수로 지정해 주세요.");
    }
    const passwordHash = await bcrypt.hash(password, 12);
    await pool.query("INSERT INTO app_users(id,username,password_hash,is_admin) VALUES ($1,$2,$3,true)", [randomUUID(), username.trim(), passwordHash]);
    console.log("관리자 계정 생성 완료");
  } else {
    throw new Error("사용법: tsx scripts/database.ts init | admin");
  }
} catch (error) {
  console.error((error as { code?: string }).code === "23505" ? "이미 존재하는 관리자 이름입니다." : (error as Error).message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
