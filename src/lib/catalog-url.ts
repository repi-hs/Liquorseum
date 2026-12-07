export function catalogUrl({ search, category, sort, page, excludeWished, excludeCollected }: {
  search?: string; category?: string; sort?: string; page?: number;
  excludeWished?: boolean; excludeCollected?: boolean;
} = {}) {
  const params = new URLSearchParams();
  if (search) params.set("search", search);
  if (category) params.set("category", category);
  if (sort && sort !== "recent") params.set("sort", sort);
  if (excludeWished) params.set("excludeWished", "1");
  if (excludeCollected) params.set("excludeCollected", "1");
  if (page && page > 1) params.set("page", String(page));
  return params.size ? `/search?${params}` : "/search";
}
