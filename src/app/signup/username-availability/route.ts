import type { NextRequest } from "next/server";
import { database } from "@/lib/db";
import { signupUsernamePattern } from "@/lib/validation";

export async function GET(request: NextRequest) {
  const username = request.nextUrl.searchParams.get("username") ?? "";
  const headers = { "Cache-Control": "no-store" };
  if (!signupUsernamePattern.test(username)) return new Response(null, { status: 400, headers });

  try {
    const result = await database().query("SELECT 1 FROM app_users WHERE username = $1", [username]);
    return Response.json({ available: result.rowCount === 0 }, { headers });
  } catch (error) {
    console.error("가입 아이디 중복 확인 실패", (error as Error).name);
    return new Response(null, { status: 503, headers });
  }
}
