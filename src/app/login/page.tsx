import { redirect } from "next/navigation";
import { getUser } from "@/lib/auth";
import { safeMemberReturnTo, safeReturnTo } from "@/lib/validation";
import { LoginForm } from "@/components/LoginForm";
export const metadata = { title: "로그인" };
export default async function Login({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { returnTo } = await searchParams;
  const destination = safeReturnTo(returnTo);
  const user = await getUser();
  if (user) redirect(user.isAdmin ? destination : safeMemberReturnTo(returnTo));
  return <LoginForm returnTo={destination} />;
}
