import Link from "next/link";
import { redirect } from "next/navigation";
import { CorrectionCard } from "@/components/CorrectionList";
import { MyPage } from "@/components/MyPage";
import { parseRequestPageNumber, RequestPagination } from "@/components/RequestPagination";
import { getUser } from "@/lib/auth";
import { listOwnCorrections } from "@/lib/corrections";

export const metadata = { title: "내 정정 요청" };

export default async function OwnCorrections({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await getUser();
  if (!user) redirect("/login?returnTo=%2Fcorrections");
  const params = await searchParams;
  const result = await listOwnCorrections(user.id, parseRequestPageNumber(params.page));

  return <MyPage active="corrections">
    {params.submitted === "1" && <p className="correction-notice" role="status">정보 정정 요청을 접수했습니다.</p>}
    {result.items.length > 0
      ? <div className="correction-list">{result.items.map(entry => <CorrectionCard key={entry.id} entry={entry} />)}</div>
      : <div className="empty-state">
        <p>보낸 정보 정정 요청이 없습니다.</p>
        <p>미니어처 상세 화면에서 정보 정정 요청을 보낼 수 있습니다.</p>
        <Link className="collection-browse" href="/">미니어처 둘러보기</Link>
      </div>}
    <RequestPagination page={result.page} totalPages={result.totalPages} pageUrl={page => `/corrections?page=${page}`} label="내 정정 요청 페이지" />
  </MyPage>;
}
