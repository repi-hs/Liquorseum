import Link from "next/link";
import { cache } from "react";
import { notFound } from "next/navigation";
import { getItem, getCategoryCounts } from "@/lib/catalog";
import { getUser } from "@/lib/auth";
import { SearchBar } from "@/components/SearchBar";
import { DetailButtons } from "@/components/DetailButtons";
import { ItemPhotoGallery } from "@/components/ItemPhotoGallery";

const loadDetail = cache(async (id: string) => {
  const user = await getUser();
  const item = await getItem(id, user?.id);
  return { item, user };
});

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { item } = await loadDetail((await params).id);
  return { title: item?.name || "미니어처 정보" };
}

export default async function Detail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [{ item, user }, counts] = await Promise.all([loadDetail(id), getCategoryCounts()]);
  if (!item) notFound();
  return <><SearchBar counts={counts} variant="search-box-detail" />
    <article className="detail-wrap">
      <ItemPhotoGallery key={item.id} name={item.name} photos={item.photos.map(({ id, thumbnailUrl, detailUrl }) => ({ id, thumbnailUrl, detailUrl }))} />
      <div className="info"><h1>{item.name}</h1><dl>
      {[["대분류", item.category], ["제조방식", item.productionMethod], ["지리적 분류", item.geographicalClassification], ["회사", item.company], ["도수", `${Number(item.alcoholContent)}%`], ["병 재질", item.bottleMaterial], ...(item.volume ? [["용량", `${item.volume}ml`]] : [])].map(([label, value]) => <div key={label}><dt className="sr-only">{label}</dt><dd>{value}</dd></div>)}
    </dl>{item.remarks && <p className="detail-remarks">{item.remarks}</p>}
      <p className="detail-counts" aria-live="polite" aria-atomic="true">
        <span>찜한 사람 <strong>{item.wishCount.toLocaleString("ko-KR")}명</strong></span>
        <span>소장한 사람 <strong>{item.collectionCount.toLocaleString("ko-KR")}명</strong></span>
      </p>
      <div className="detail-info-actions">
        {user?.isAdmin && <Link className="edit-link" href={`/items/${item.id}/edit`}>Edit Item</Link>}
        <Link className="detail-correction-link" href={`/items/${item.id}/correction`}>정보 정정 요청</Link>
      </div>
    </div><DetailButtons itemId={item.id} isLoggedIn={Boolean(user)} isCollected={item.isCollected} isWished={item.isWished} /></article>
  </>;
}
