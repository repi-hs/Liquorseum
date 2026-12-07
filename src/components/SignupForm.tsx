"use client";

import Link from "next/link";
import { useActionState, useEffect, useState } from "react";
import { signupAction } from "@/app/auth-actions";
import type { ActionState } from "@/lib/types";
import { signupUsernamePattern } from "@/lib/validation";

const availabilityMessages = {
  checking: "아이디를 확인하고 있습니다.",
  available: "사용 가능한 아이디입니다.",
  taken: "이미 사용 중인 아이디입니다.",
  failed: "지금은 중복 여부를 확인할 수 없습니다. 가입 시 다시 확인합니다.",
};

export function SignupForm() {
  const [state, action, pending] = useActionState(signupAction, {} as ActionState);
  const [username, setUsername] = useState(state.values?.username ?? "");
  const [check, setCheck] = useState<{ username: string; status: keyof typeof availabilityMessages } | null>(null);
  const status = check?.username === username ? check.status : undefined;
  const usernameError = state.values?.username === username ? state.errors?.username : undefined;
  const invalidUsername = Boolean(usernameError) || status === "taken";

  useEffect(() => {
    if (!signupUsernamePattern.test(username)) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setCheck({ username, status: "checking" });
      try {
        const response = await fetch(`/signup/username-availability?${new URLSearchParams({ username })}`, {
          signal: controller.signal, cache: "no-store",
        });
        if (!response.ok) throw new Error("아이디 확인 실패");
        const { available } = await response.json();
        if (!controller.signal.aborted) setCheck({ username, status: available ? "available" : "taken" });
      } catch {
        if (!controller.signal.aborted) setCheck({ username, status: "failed" });
      }
    }, 500);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [username]);

  return <>
    <h1>회원가입</h1>
    {state.error && <p role="alert" className="field-error">{state.error}</p>}
    <form action={action}>
      <label htmlFor="username">아이디</label>
      <input id="username" name="username" placeholder="아이디를 입력하세요" autoComplete="username" required minLength={3} maxLength={30}
        pattern={signupUsernamePattern.source} value={username}
        onChange={event => { setUsername(event.target.value); setCheck(null); }}
        aria-invalid={invalidUsername} aria-describedby="username-hint username-error" />
      <p id="username-hint" className="field-hint">영문, 숫자, 밑줄(_) 3~30자 · 대소문자를 구분합니다.</p>
      <p id="username-error" className={invalidUsername ? "field-error" : "field-hint"} data-status={status} role="status">
        {usernameError || (status && availabilityMessages[status])}
      </p>

      <label htmlFor="password">비밀번호</label>
      <input id="password" name="password" placeholder="비밀번호를 입력하세요" type="password" autoComplete="new-password" required minLength={12} maxLength={72}
        aria-invalid={Boolean(state.errors?.password)} aria-describedby="password-hint password-error" />
      <p id="password-hint" className="field-hint">12자 이상 입력해 주세요. 영문·숫자는 최대 72자입니다.</p>
      <p id="password-error" className="field-error" role="alert">{state.errors?.password}</p>

      <label htmlFor="passwordConfirm">비밀번호 확인</label>
      <input id="passwordConfirm" name="passwordConfirm" placeholder="비밀번호를 한 번 더 입력하세요" type="password" autoComplete="new-password" required minLength={12} maxLength={72}
        aria-invalid={Boolean(state.errors?.passwordConfirm)} aria-describedby="passwordConfirm-error" />
      <p id="passwordConfirm-error" className="field-error" role="alert">{state.errors?.passwordConfirm}</p>
      <button className="primary-button" disabled={pending}>{pending ? "가입 중..." : "회원가입"}</button>
    </form>
    <p className="auth-link">이미 계정이 있으신가요? <Link href="/login">로그인</Link></p>
  </>;
}
