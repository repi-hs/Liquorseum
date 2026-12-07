import { notFound } from "next/navigation";
import { cache } from "react";
import { requireAdmin } from "@/lib/auth";
import { getItem } from "@/lib/catalog";
import { ItemForm } from "@/components/ItemForm";
const loadItem = cache(getItem);

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requireAdmin(`/items/${id}/edit`);
  const item = await loadItem(id);
  return { title: item ? `${item.name} 수정` : "미니어처 수정" };
}
export default async function EditItem({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requireAdmin(`/items/${id}/edit`);
  const item = await loadItem(id);
  if (!item) notFound();
  return <ItemForm key={item.id} item={item} />;
}
