"use client";

import { Fragment } from "react";
import Link from "next/link";
import { catalogUrl } from "@/lib/catalog-url";
import { useCatalogQuery } from "./CatalogQuery";

export function CatalogPagination({ page, pageCount }: {
  page: number; pageCount: number;
}) {
  const { query } = useCatalogQuery();
  const pageUrl = (page: number) => catalogUrl({ ...query, page });
  const pages = [...new Set([1, page - 1, page, page + 1, pageCount])]
    .filter(number => number >= 1 && number <= pageCount).sort((a, b) => a - b);

  return <nav className="search-pagination" aria-label="검색 결과 페이지"><ul className="pagination">
    {page > 1 && <li><Link href={pageUrl(page - 1)} rel="prev" aria-label="이전 페이지" /></li>}
    {pages.map((number, index) => <Fragment key={number}>
      {index > 0 && number - pages[index - 1] > 1 && <li className="page-gap" aria-hidden="true">…</li>}
      <li className={number === page ? "active" : ""}><Link href={pageUrl(number)} aria-current={number === page ? "page" : undefined}>{number}</Link></li>
    </Fragment>)}
    {page < pageCount && <li><Link href={pageUrl(page + 1)} rel="next" aria-label="다음 페이지" /></li>}
  </ul></nav>;
}
