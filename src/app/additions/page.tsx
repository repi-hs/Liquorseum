import Link from "next/link";
import { redirect } from "next/navigation";
import { AdditionCard } from "@/components/AdditionCard";
import { MyPage } from "@/components/MyPage";
import { parseRequestPageNumber, RequestPagination } from "@/components/RequestPagination";
import { listOwnAdditions } from "@/lib/additions";
import { getUser } from "@/lib/auth";

export const metadata = { title: "내 추가 요청" };

export default async function OwnAdditions({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await getUser();
  if (!user) redirect("/login?returnTo=%2Fadditions");
  const params = await searchParams;
  const result = await listOwnAdditions(user.id, parseRequestPageNumber(params.page));

  return <MyPage active="additions">
    {params.submitted === "1" && <p className="correction-notice" role="status">미니어처 추가 요청을 접수했습니다.</p>}
    <p className="correction-intro"><Link className="correction-text-link" href="/additions/new">미니어처 추가 요청</Link></p>
    {result.items.length > 0
      ? <div className="correction-list">{result.items.map(entry => <AdditionCard key={entry.id} entry={entry} />)}</div>
      : <p className="empty-state">보낸 미니어처 추가 요청이 없습니다.</p>}
    <RequestPagination page={result.page} totalPages={result.totalPages} pageUrl={page => `/additions?page=${page}`} label="내 추가 요청 페이지" />
  </MyPage>;
}
