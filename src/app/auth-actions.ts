"use server";

import { randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";
import { redirect } from "next/navigation";
import { getUser, reserveSignupAttempt, signIn, signOut } from "@/lib/auth";
import { database } from "@/lib/db";
import type { ActionState } from "@/lib/types";
import { safeMemberReturnTo, safeReturnTo, validateSignup } from "@/lib/validation";

export async function loginAction(_previous: ActionState, form: FormData): Promise<ActionState> {
  const username = String(form.get("username") || "").trim();
  const password = String(form.get("password") || "");
  try {
    if (!(await signIn(username, password))) return { error: "로그인 정보를 확인해 주세요. 반복 실패 시 15분 뒤 다시 시도해 주세요.", values: { username } };
  } catch (error) {
    console.error("로그인 처리 실패", (error as Error).name);
    return { error: "로그인 처리 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.", values: { username } };
  }
  const user = await getUser();
  const destination = user?.isAdmin ? safeReturnTo(form.get("returnTo")) : safeMemberReturnTo(form.get("returnTo"));
  redirect(`${destination}?notice=logged-in`);
}

export async function signupAction(_previous: ActionState, form: FormData): Promise<ActionState> {
  if (await getUser()) redirect("/");
  const { username, password, errors } = validateSignup(form);
  const values = { username };
  if (Object.keys(errors).length) return { errors, values };

  try {
    const retryAfterSeconds = await reserveSignupAttempt();
    if (retryAfterSeconds > 0) {
      return { error: `가입 요청이 많습니다. ${retryAfterSeconds}초 후 다시 시도해 주세요.`, values };
    }
    const passwordHash = await bcrypt.hash(password, 12);
    const result = await database().query(
      `INSERT INTO app_users(id,username,password_hash,active,is_admin)
       VALUES ($1,$2,$3,true,false) ON CONFLICT (username) DO NOTHING RETURNING id`,
      [randomUUID(), username, passwordHash],
    );
    if (!result.rowCount) return { errors: { username: "이미 사용 중인 아이디입니다." }, values };
  } catch (error) {
    console.error("회원가입 처리 실패", (error as Error).name);
    return { error: "회원가입 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.", values };
  }
  redirect("/login?notice=signed-up");
}

export async function logoutAction(): Promise<void> {
  await signOut();
  redirect("/?notice=logged-out");
}
