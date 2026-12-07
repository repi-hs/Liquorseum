"use client";

import { createContext, startTransition, useContext, useOptimistic, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import type { CatalogSort } from "@/lib/catalog";
import { catalogUrl } from "@/lib/catalog-url";

type CatalogQuery = {
  search: string;
  category: string;
  sort: CatalogSort;
  excludeWished: boolean;
  excludeCollected: boolean;
};

export const CatalogQueryContext = createContext<{
  query: CatalogQuery;
  change: (updates: Partial<CatalogQuery>, scroll?: boolean) => void;
} | null>(null);

export function CatalogQueryProvider({ applied, children }: { applied: CatalogQuery; children: ReactNode }) {
  const router = useRouter();
  const [query, setQuery] = useOptimistic(applied);

  function change(updates: Partial<CatalogQuery>, scroll = false) {
    const next = { ...query, ...updates };
    startTransition(() => {
      setQuery(next);
      router.push(catalogUrl(next), { scroll });
    });
  }

  return <CatalogQueryContext.Provider value={{ query, change }}>{children}</CatalogQueryContext.Provider>;
}

export function useCatalogQuery() {
  const catalog = useContext(CatalogQueryContext);
  if (!catalog) throw new Error("도감 목록의 검색 조건을 불러올 수 없습니다.");
  return catalog;
}
