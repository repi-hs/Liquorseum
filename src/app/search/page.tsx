import Link from "next/link";
import { listItems, getCategoryCounts, normalizeCatalogSort } from "@/lib/catalog";
import { getUser } from "@/lib/auth";
import { SearchBar } from "@/components/SearchBar";
import { CatalogActivity } from "@/components/CatalogActivity";
import { CatalogExclusions } from "@/components/CatalogExclusions";
import { CatalogQueryProvider } from "@/components/CatalogQuery";
import { CatalogPagination } from "@/components/CatalogPagination";
import { CatalogSortSelect } from "@/components/CatalogSortSelect";
export const metadata = { title: "미니어처 목록" };

export default async function Search({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const search = (Array.isArray(params.search) ? params.search[0] : params.search || "").trim().slice(0, 500);
  const category = (Array.isArray(params.category) ? params.category[0] : params.category || "").trim();
  const requestedPage = Number(Array.isArray(params.page) ? params.page[0] : params.page);
  const page = Number.isSafeInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;
  const sort = normalizeCatalogSort(Array.isArray(params.sort) ? params.sort[0] : params.sort);
  const user = await getUser();
  const filters = {
    excludeWished: Boolean(user) && params.excludeWished === "1",
    excludeCollected: Boolean(user) && params.excludeCollected === "1",
  };
  const query = { search, category, sort, ...filters };
  const [result, counts] = await Promise.all([listItems({ ...query, page, limit: 10, viewerId: user?.id }), getCategoryCounts()]);
  return <CatalogQueryProvider applied={query}><SearchBar counts={counts} search={search} variant="search-box-results" />
    <div className="search-results-layout">
      <header className="catalog-toolbar">
        <div className="catalog-heading"><h1>{category || (search ? "검색 결과" : "전체 보기")}</h1><span>{`총 ${result.total.toLocaleString("ko-KR")}종`}</span>
          <Link className="correction-text-link" href="/additions/new">미니어처 추가 요청</Link>
        </div>
        <div className="catalog-controls">
          {user && <CatalogExclusions />}
          <CatalogSortSelect sort={sort} page={result.page} total={result.total} />
        </div>
      </header>
      <div className="search-grid-container">
      {result.items.map(item => <Link href={`/items/${item.id}`} className="search-grid-item" key={item.id}>
        <div className="search-grid-photo">{item.photos[0] ? <img src={item.photos[0].thumbnailUrl} alt={item.name} width={512} height={512} loading="lazy" /> : <span className="no-image">No Image</span>}</div>
        <div className="search-grid-info"><h2>{item.name}</h2>
          <CatalogActivity {...item} />
          <p>대분류 : {item.category}</p><p>제조방식 : {item.productionMethod}</p><p>지리적 분류 : {item.geographicalClassification}</p><p>회사 : {item.company}</p><p>도수 : {Number(item.alcoholContent)}%</p>
          {item.volume && <p>용량 : {item.volume}ml</p>}<p>병 재질 : {item.bottleMaterial}</p>{item.remarks && <p className="remarks">비고 : {item.remarks}</p>}
        </div>
      </Link>)}
      {result.items.length === 0 && (search || category || filters.excludeWished || filters.excludeCollected ? (
        <div className="empty-state search-no-results">
          <p>검색 결과가 없습니다.</p>
          <Link href="/search">전체 보기 <span aria-hidden="true">›</span></Link>
        </div>
      ) : <p className="empty-state">등록된 미니어처가 없습니다.</p>)}
    </div>
    {result.pageCount > 1 && <CatalogPagination page={result.page} pageCount={result.pageCount} />}</div>
  </CatalogQueryProvider>;
}
