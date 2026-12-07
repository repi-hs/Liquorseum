"use client";

import { type ReactNode, useContext, useId, useState } from "react";
import Form from "next/form";
import Link from "next/link";
import { catalogUrl } from "@/lib/catalog-url";
import { CatalogQueryContext } from "./CatalogQuery";

function SearchPanel({ active, className, children }: { active: boolean; className: string; children: ReactNode }) {
  return <div className="search-panel" inert={!active}>
    <div className="search-panel-content"><div className={className}>{children}</div></div>
  </div>;
}

export function SearchBar({ counts, search = "", category = "", sort = "recent", variant = "", action = "/search" }: {
  counts: Record<string, number>; search?: string; category?: string; sort?: string; variant?: string;
  action?: "/search" | "/collection" | "/wishlist";
}) {
  const [view, setView] = useState("search");
  const id = useId();
  const catalog = useContext(CatalogQueryContext);
  const query = catalog?.query ?? { search, category, sort, excludeWished: false, excludeCollected: false };
  const isPersonalList = action !== "/search";
  const SearchForm = isPersonalList ? "form" : Form;

  function selectCategory(event: { preventDefault: () => void }, category: string) {
    setView("search");
    if (catalog) {
      event.preventDefault();
      catalog.change({ category }, true);
    }
  }

  return <section className="search-container">
    <div className="search-category-toggle" aria-label="검색 방식">
      <button type="button" className={view === "search" ? "active" : ""} aria-pressed={view === "search"} onClick={() => setView("search")}>Search</button>
      <span className="separator" aria-hidden="true">|</span>
      <button type="button" className={view === "category" ? "active" : ""} aria-pressed={view === "category"} onClick={() => setView("category")}>Category</button>
    </div>
    <SearchPanel active={view === "search"} className={`search-box ${variant}`}>
      <SearchForm key={isPersonalList ? JSON.stringify([search, category]) : undefined} action={action} className={isPersonalList ? "search-filter-form" : undefined}
        onSubmit={catalog ? event => {
          event.preventDefault();
          const value = new FormData(event.currentTarget).get("search");
          catalog.change({ search: String(value ?? "").trim().slice(0, 500) }, true);
        } : undefined}>
        <label className="sr-only" htmlFor={id}>미니어처 이름 또는 회사명 검색</label>
        <input key={search} type="search" id={id} name="search" placeholder="이름 또는 회사명을 입력하세요" defaultValue={search} maxLength={isPersonalList ? 500 : undefined} autoComplete="off" />
        {!isPersonalList && query.category && <input type="hidden" name="category" value={query.category} />}
        {!isPersonalList && query.sort !== "recent" && <input type="hidden" name="sort" value={query.sort} />}
        {!isPersonalList && query.excludeWished && <input type="hidden" name="excludeWished" value="1" />}
        {!isPersonalList && query.excludeCollected && <input type="hidden" name="excludeCollected" value="1" />}
        {isPersonalList && <>
          <label className="sr-only" htmlFor={`${id}-category`}>카테고리</label>
          <select className="site-select" id={`${id}-category`} name="category" defaultValue={category}>
            <option value="">전체 카테고리</option>
            {category && !Object.hasOwn(counts, category) && <option value={category}>{category} (0)</option>}
            {Object.entries(counts).map(([name, count]) => <option key={name} value={name}>{name} ({count})</option>)}
          </select>
          <button type="submit">검색</button>
        </>}
      </SearchForm>
    </SearchPanel>
    <SearchPanel active={view === "category"} className="category-buttons">
      {!isPersonalList && <Link href={catalogUrl({ ...query, category: "" })} onNavigate={event => selectCategory(event, "")}
        aria-current={!query.category && variant === "search-box-results" ? "page" : undefined}>전체 카테고리</Link>}
      {Object.entries(counts).map(([name, count]) => {
        const href = isPersonalList
          ? `${action}?${new URLSearchParams({ ...(search ? { search } : {}), category: name })}`
          : catalogUrl({ ...query, category: name });
        return <Link key={name} href={href} onNavigate={event => selectCategory(event, name)} aria-current={name === query.category ? "page" : undefined}>{name} ({String(count).padStart(4, "0")})</Link>;
      })}
      {Object.keys(counts).length === 0 && <span>등록된 카테고리가 없습니다.</span>}
    </SearchPanel>
    {isPersonalList && (search || category) && <div className="search-active-filters">
      <span>적용 중: {search && `검색어 “${search}”`}{search && category && " · "}{category && `카테고리 ${category}`}</span>
      <Link href={action} onNavigate={() => setView("search")}>조건 초기화</Link>
    </div>}
  </section>;
}
