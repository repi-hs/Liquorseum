import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { getPendingAddition } from "@/lib/additions";
import { isItemId } from "@/lib/validation";
import { ItemForm } from "@/components/ItemForm";
export const metadata = { title: "미니어처 추가" };

export default async function NewItem({ searchParams }: { searchParams: Promise<{ request?: string | string[] }> }) {
  const { request } = await searchParams;
  await requireAdmin(request === undefined ? "/items/new" : "/admin/additions");
  if (request === undefined) return <ItemForm />;
  const addition = typeof request === "string" && isItemId(request) ? await getPendingAddition(request) : null;
  if (!addition) return <section className="form-container">
    <h1>미니어처 추가 요청</h1>
    <p>이미 처리되었거나 존재하지 않는 요청입니다.</p>
    <Link className="correction-text-link" href="/admin/additions">추가 요청 목록으로</Link>
  </section>;
  const { id, name, description, evidenceUrl } = addition;
  return <ItemForm key={id} addition={{ id, name, description, evidenceUrl }} />;
}
