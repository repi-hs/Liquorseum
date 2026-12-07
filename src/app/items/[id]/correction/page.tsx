import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { CorrectionRequestForm } from "@/components/CorrectionRequestForm";
import { getUser } from "@/lib/auth";
import { getItem } from "@/lib/catalog";
import { correctionFields } from "@/lib/correction-fields";
import { isItemId } from "@/lib/validation";

export const metadata = { title: "정보 정정 요청" };

export default async function CorrectionRequest({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isItemId(id)) notFound();
  if (!await getUser()) redirect(`/login?returnTo=${encodeURIComponent(`/items/${id}/correction`)}`);
  const item = await getItem(id);
  if (!item) notFound();

  const photo = item.photos[0];
  const values = {
    ...item,
    alcoholContent: `${item.alcoholContent}%`,
    volume: item.volume === null ? "" : `${item.volume}ml`,
  };

  return <div className="item-edit-layout correction-request-layout">
    <aside className="item-preview" aria-label="미리보기: 현재 등록 정보">
      <p className="item-preview-label">현재 등록 정보</p>
      <div className="item-preview-photo">
        {photo
          ? <img src={photo.thumbnailUrl} alt={item.name} width={512} height={512} />
          : <div className="no-image">No Image</div>}
      </div>
      <h2><Link className="correction-text-link" href={`/items/${item.id}`}>{item.name}</Link></h2>
      <dl>
        {correctionFields.map(({ key, label }) => key !== "name" &&
          <div key={key}><dt>{label}</dt><dd>{values[key] || "—"}</dd></div>)}
      </dl>
    </aside>
    <section className="form-container correction-request">
      <h1>정보 정정 요청</h1>
      <p className="correction-intro">정정할 항목과 그 이유를 알려 주세요. 처리 상태는 마이페이지에서 확인할 수 있습니다.</p>
      <CorrectionRequestForm itemId={item.id} />
    </section>
  </div>;
}
