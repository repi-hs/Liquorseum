import Link from "next/link";
import { AdditionCard, additionLabels } from "@/components/AdditionCard";
import { RejectAdditionForm } from "@/components/AdditionForms";
import { parseRequestPageNumber, RequestPagination } from "@/components/RequestPagination";
import { listAdminAdditions, type AdditionStatus } from "@/lib/additions";
import { requireAdmin } from "@/lib/auth";

export const metadata = { title: "미니어처 추가 요청 관리" };

const statuses: AdditionStatus[] = ["pending", "approved", "rejected"];

export default async function AdminAdditions({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdmin("/admin/additions");
  const params = await searchParams;
  const status = statuses.find(value => value === params.status) ?? "pending";
  const result = await listAdminAdditions(parseRequestPageNumber(params.page), status);

  return <section className="collection-page correction-management">
    <h1>미니어처 추가 요청 관리</h1>
    <nav className="my-page-tabs" aria-label="추가 요청 상태">
      {statuses.map(value => <Link key={value} href={`/admin/additions?status=${value}`} aria-current={value === status ? "page" : undefined}>{additionLabels[value]}</Link>)}
    </nav>
    {params.reviewed === "1" && <p className="correction-notice" role="status">처리 결과를 저장했습니다.</p>}
    {result.items.length > 0 ? <div className="correction-list">
      {result.items.map(entry => <AdditionCard key={entry.id} entry={entry}>
        {entry.status === "pending" && <div className="correction-review">
          <Link className="correction-text-link" href={`/items/new?request=${entry.id}`}>도감에 등록</Link>
          <RejectAdditionForm requestId={entry.id} />
        </div>}
      </AdditionCard>)}
    </div> : <p className="empty-state">{status === "pending" ? "검토할 추가 요청이 없습니다." : "해당 상태의 추가 요청이 없습니다."}</p>}
    <RequestPagination page={result.page} totalPages={result.totalPages} pageUrl={page => `/admin/additions?status=${status}&page=${page}`} label="추가 요청 관리 페이지" />
  </section>;
}
