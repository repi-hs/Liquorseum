import Link from "next/link";
import { redirect } from "next/navigation";
import { getUser } from "@/lib/auth";
import { getWishedCategoryCounts, listWishedItems } from "@/lib/catalog";
import { MyPage, PersonalItemList, personalListParams } from "@/components/MyPage";
import { SearchBar } from "@/components/SearchBar";

export const metadata = { title: "찜 목록" };

export default async function Wishlist({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await getUser();
  if (!user) redirect("/login?returnTo=%2Fwishlist");
  const params = personalListParams(await searchParams);
  const { search, category } = params;
  const [result, counts] = await Promise.all([
    listWishedItems(user.id, params), getWishedCategoryCounts(user.id),
  ]);
  const filtered = Boolean(search || category);
  const pageUrl = (page: number) => `/wishlist?${new URLSearchParams({
    ...(search ? { search } : {}), ...(category ? { category } : {}), page: String(page),
  })}`;

  return <MyPage active="wishlist">
    <p className="collection-summary">{filtered ? "검색 결과" : "총"} {result.total}개</p>
    <SearchBar counts={counts} search={search} category={category} action="/wishlist" />
    <PersonalItemList result={result} pageUrl={pageUrl} paginationLabel="찜 목록 페이지" empty={filtered
      ? <><p>조건에 맞는 찜 항목이 없습니다.</p><Link className="collection-browse" href="/wishlist">조건 초기화하고 전체 찜 목록 보기</Link></>
      : <><p>아직 찜한 미니어처가 없습니다.</p><p>미니어처 상세 화면에서 Wish를 눌러 주세요.</p><Link className="collection-browse" href="/">미니어처 둘러보기</Link></>}
    />
  </MyPage>;
}
