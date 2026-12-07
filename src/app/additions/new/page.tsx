import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import { AdditionRequestForm } from "@/components/AdditionForms";
import { getUser } from "@/lib/auth";

export const metadata = { title: "미니어처 추가 요청" };

export default async function NewAddition() {
  if (!(await getUser())) redirect("/login?returnTo=%2Fadditions%2Fnew");

  return <section className="form-container correction-request">
    <h1>미니어처 추가 요청</h1>
    <p className="correction-intro">도감에 없는 미니어처의 정보를 보내 주세요. 관리자가 검토하면 마이페이지의 ‘내 추가 요청’에서 결과를 확인할 수 있습니다.</p>
    <AdditionRequestForm requestId={randomUUID()} />
  </section>;
}
