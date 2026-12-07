import Link from "next/link";
import { redirect } from "next/navigation";
import { getUser } from "@/lib/auth";
import { listItems, getCategoryCounts } from "@/lib/catalog";
import { SearchBar } from "@/components/SearchBar";
import { MyPage, PersonalItemList, personalListParams } from "@/components/MyPage";

export const metadata = { title: "내 소장품" };

export default async function Collection({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await getUser();
  if (!user) redirect("/login?returnTo=%2Fcollection");
  const { page, search, category } = personalListParams(await searchParams);
  const [result, counts] = await Promise.all([
    listItems({ collectionUserId: user.id, search, category, page, limit: 20 }), getCategoryCounts(user.id),
  ]);
  const filtered = Boolean(search || category);
  const pageUrl = (page: number) => `/collection?${new URLSearchParams({ search, category, page: String(page) })}`;
  return <MyPage active="collection">
    <p className="collection-summary">{filtered ? "검색 결과" : "총"} {result.total}개</p>
    <SearchBar counts={counts} search={search} category={category} action="/collection" />
    <PersonalItemList result={result} pageUrl={pageUrl} paginationLabel="내 소장품 페이지" empty={filtered
      ? <><p>조건에 맞는 소장품이 없습니다.</p><Link className="collection-browse" href="/collection">조건 초기화하고 전체 소장품 보기</Link></>
      : <><p>아직 등록한 소장품이 없습니다.</p><p>미니어처 상세 화면에서 Collect를 눌러 주세요.</p><Link className="collection-browse" href="/">미니어처 둘러보기</Link></>}
    />
  </MyPage>;
}
