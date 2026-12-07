import Link from "next/link";
import type { ReactNode } from "react";
import type { Item } from "@/lib/types";

export function personalListParams(params: Record<string, string | string[] | undefined>) {
  const first = (value: string | string[] | undefined) => Array.isArray(value) ? value[0] : value;
  return {
    page: first(params.page),
    search: (first(params.search) ?? "").trim().slice(0, 500),
    category: (first(params.category) ?? "").trim(),
  };
}

const myPageTabs = {
  collection: "내 소장품",
  wishlist: "찜 목록",
  corrections: "내 정정 요청",
  additions: "내 추가 요청",
};

export function MyPage({ active, children }: { active: keyof typeof myPageTabs; children: ReactNode }) {
  return <section className="collection-page">
    <h1>마이페이지</h1>
    <nav className="my-page-tabs" aria-label="마이페이지 목록">
      {Object.entries(myPageTabs).map(([key, label]) => <Link key={key} href={`/${key}`} aria-current={active === key ? "page" : undefined}>{label}</Link>)}
    </nav>
    <section aria-labelledby="personal-list-title">
      <h2 className="personal-list-heading" id="personal-list-title">{myPageTabs[active]}</h2>
      {children}
    </section>
  </section>;
}

export function PersonalItemList({ result, empty, pageUrl, paginationLabel }: {
  result: { items: Item[]; page: number; pageCount: number };
  empty: ReactNode; pageUrl: (page: number) => string; paginationLabel: string;
}) {
  return <>
    {result.items.length ? <div className="collection-grid">
      {result.items.map(item => <Link key={item.id} href={`/items/${item.id}`} className="collection-card">
        <div className="collection-photo">{item.photos[0]
          ? <img src={item.photos[0].thumbnailUrl} alt={item.name} loading="lazy" width={512} height={512} />
          : <span className="no-image">No Image</span>}</div>
        <h3>{item.name}</h3><p>{item.company}</p>
      </Link>)}
    </div> : <div className="empty-state">{empty}</div>}
    {result.pageCount > 1 && <nav className="search-pagination" aria-label={paginationLabel}><ul className="pagination">
      {result.page > 1 && <li><Link href={pageUrl(result.page - 1)} rel="prev" aria-label="이전 페이지" /></li>}
      <li className="active"><span aria-current="page">{result.page} / {result.pageCount}</span></li>
      {result.page < result.pageCount && <li><Link href={pageUrl(result.page + 1)} rel="next" aria-label="다음 페이지" /></li>}
    </ul></nav>}
  </>;
}
