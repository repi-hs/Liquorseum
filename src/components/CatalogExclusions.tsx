"use client";

import { useCatalogQuery } from "./CatalogQuery";
import { CatalogCheckmark } from "./CatalogCheckmark";

const buttons = [
  ["excludeWished", "찜한 항목 제외"],
  ["excludeCollected", "소장한 항목 제외"],
] as const;

export function CatalogExclusions() {
  const { query, change } = useCatalogQuery();
  return <>{buttons.map(([key, label]) => (
    <button key={key} type="button" className="catalog-exclusion" aria-pressed={query[key]}
      onClick={() => change({ [key]: !query[key] })}>
      <svg viewBox="4 4 16 16" aria-hidden="true">
        {query[key] && <CatalogCheckmark />}
      </svg>
      {label}
    </button>
  ))}</>;
}
