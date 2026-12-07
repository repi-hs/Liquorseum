import { redirect } from "next/navigation";
import { getUser } from "@/lib/auth";
import { SignupForm } from "@/components/SignupForm";

export const metadata = { title: "회원가입" };

export default async function Signup() {
  if (await getUser()) redirect("/");
  return <SignupForm />;
}
