import Link from "next/link";
import { CorrectionCard } from "@/components/CorrectionList";
import { CorrectionReviewForm } from "@/components/CorrectionReviewForm";
import { parseRequestPageNumber, RequestPagination } from "@/components/RequestPagination";
import { requireAdmin } from "@/lib/auth";
import { correctionStatusLabel, matchesCorrectionValue, type CorrectionStatus } from "@/lib/correction-fields";
import { listAdminCorrections } from "@/lib/corrections";

export const metadata = { title: "정보 정정 요청 관리" };

const statuses: CorrectionStatus[] = ["pending", "applied", "rejected"];

export default async function AdminCorrections({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdmin("/admin/corrections");
  const params = await searchParams;
  const status = statuses.find(value => value === params.status) ?? "pending";
  const result = await listAdminCorrections(parseRequestPageNumber(params.page), status);

  return <section className="collection-page correction-management">
    <h1>정보 정정 요청 관리</h1>
    <nav className="my-page-tabs" aria-label="정정 요청 상태">
      {statuses.map(value => <Link key={value} href={`/admin/corrections?status=${value}`} aria-current={status === value ? "page" : undefined}>{correctionStatusLabel(value)}</Link>)}
    </nav>
    {params.reviewed === "1" && <p className="correction-notice" role="status">처리 결과를 저장했습니다.</p>}
    {status === "pending" && <p className="correction-intro">요청을 반영하려면 미니어처 수정 화면에서 해당 값을 먼저 저장한 뒤, 여기에서 반영으로 처리하세요.</p>}
    {result.items.length > 0 ? <div className="correction-list">
      {result.items.map(entry => <CorrectionCard key={entry.id} entry={entry} currentValue={entry.currentValue} requester={entry.username}>
        {entry.status === "pending" && <div className="correction-review">
          {entry.itemId && <Link className="correction-text-link" href={`/items/${entry.itemId}/edit`}>미니어처 정보 수정</Link>}
          <CorrectionReviewForm
            requestId={entry.id}
            canApply={entry.currentValue !== null && entry.currentValue !== entry.originalValue}
            applyNeedsReason={entry.currentValue !== null && !matchesCorrectionValue(entry.field, entry.proposedValue, entry.currentValue)}
          />
        </div>}
      </CorrectionCard>)}
    </div> : <div className="empty-state"><p>{status === "pending" ? "검토할 요청이 없습니다." : "해당 상태의 요청이 없습니다."}</p></div>}
    <RequestPagination page={result.page} totalPages={result.totalPages} pageUrl={page => `/admin/corrections?status=${status}&page=${page}`} label="정정 요청 관리 페이지" />
  </section>;
}
