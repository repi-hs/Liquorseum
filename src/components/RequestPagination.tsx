import Link from "next/link";

export function parseRequestPageNumber(value: string | string[] | undefined) {
  const page = Number(Array.isArray(value) ? value[0] : value);
  return Number.isSafeInteger(page) && page > 0 ? page : 1;
}

export function RequestPagination({ page, totalPages, pageUrl, label }: {
  page: number;
  totalPages: number;
  pageUrl: (page: number) => string;
  label: string;
}) {
  if (totalPages < 2) return null;

  return <nav className="search-pagination" aria-label={label}>
    <ul className="pagination">
      {page > 1 && <li><Link href={pageUrl(page - 1)} rel="prev" aria-label="이전 페이지" /></li>}
      <li className="active"><span aria-current="page">{page} / {totalPages}</span></li>
      {page < totalPages && <li><Link href={pageUrl(page + 1)} rel="next" aria-label="다음 페이지" /></li>}
    </ul>
  </nav>;
}
