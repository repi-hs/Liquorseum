import "server-only";
import { Pool, type PoolClient } from "pg";

const globalDatabase = globalThis as unknown as { liquorseumPool?: Pool };

export function database(): Pool {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL을 설정한 뒤 DB 초기화를 실행해야 합니다.");
  }
  if (!globalDatabase.liquorseumPool) {
    globalDatabase.liquorseumPool = new Pool({
      connectionString: process.env.DATABASE_URL,
      max: 10,
      connectionTimeoutMillis: 5000,
      idleTimeoutMillis: 30000,
      statement_timeout: 15000,
    });
  }
  return globalDatabase.liquorseumPool;
}

export async function transaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await database().connect();
  try {
    await client.query("BEGIN");
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}
