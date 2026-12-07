import Link from "next/link";
import { redirect } from "next/navigation";
import { listItems, getCategoryCounts, normalizeCatalogSort } from "@/lib/catalog";
import { catalogUrl } from "@/lib/catalog-url";
import { getUser } from "@/lib/auth";
import { SearchBar } from "@/components/SearchBar";
import { CatalogActivity } from "@/components/CatalogActivity";
export const metadata = { title: "홈" };

export default async function Home({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const first = (key: string) => Array.isArray(params[key]) ? params[key][0] : params[key];
  const category = first("category")?.trim();
  if (category) {
    redirect(catalogUrl({
      category, search: first("search")?.trim(), sort: normalizeCatalogSort(first("sort")), page: Number(first("page")),
      excludeWished: first("excludeWished") === "1", excludeCollected: first("excludeCollected") === "1",
    }));
  }
  const user = await getUser();
  const [result, counts] = await Promise.all([listItems({ limit: 40, viewerId: user?.id }), getCategoryCounts()]);
  return <>
    <SearchBar counts={counts} />
    <div className="home-layout">
      <div className="feed-container"><picture><img src="/brand/feed.webp" alt="Liquorseum 미니어처 컬렉션" className="feed-image" /></picture></div>
      <div className="grid-container-top-text">
        <h1>Latest additions</h1>
        <Link href="/search">전체 보기 <span aria-hidden="true">›</span></Link>
      </div>
      <div className="grid-container">
        {result.items.map(item => <Link key={item.id} href={`/items/${item.id}`} className="grid-item">
          <span className="sr-only">{item.name} 상세 보기</span>
          <span className="grid-item-photo">{item.photos[0]
            ? <img src={item.photos[0].thumbnailUrl} alt="" loading="lazy" width={512} height={512} />
            : <span className="no-image">No Image</span>}</span>
          <CatalogActivity {...item} />
        </Link>)}
        {result.items.length === 0 && <p className="empty-state">등록된 미니어처가 없습니다.</p>}
      </div>
    </div>
  </>;
}
