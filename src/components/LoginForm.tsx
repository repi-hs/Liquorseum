"use client";
import { useActionState } from "react";
import Link from "next/link";
import { loginAction } from "@/app/auth-actions";

export function LoginForm({ returnTo = "/" }: { returnTo?: string }) {
  const [state, action, pending] = useActionState(loginAction, {} as { error?: string; errors?: Record<string, string>; values?: Record<string, string> });
  return <><h1>로그인</h1>
    {state.error && <p role="alert" className="field-error">{state.error}</p>}
    <form action={action}>
      <input type="hidden" name="returnTo" value={returnTo} />
      <label htmlFor="username">아이디</label><input id="username" name="username" placeholder="아이디를 입력하세요" autoComplete="username" autoFocus required defaultValue={state.values?.username || ""} />
      <label htmlFor="password">비밀번호</label><input id="password" name="password" type="password" placeholder="비밀번호를 입력하세요" autoComplete="current-password" required />
      <button className="primary-button" disabled={pending}>{pending ? "로그인 중..." : "Login"}</button>
    </form>
    <p className="auth-link">아직 계정이 없으신가요? <Link href="/signup">회원가입</Link></p>
  </>;
}
