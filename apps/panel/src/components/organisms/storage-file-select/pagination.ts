export function mergePage<T>(current: T[], page: T[], skip: number, keyOf: (item: T) => string | undefined): T[] {
  if (skip === 0) return page;
  const seen = new Set(current.map(keyOf));
  return [...current, ...page.filter(item => !seen.has(keyOf(item)))];
}

export function hasMorePages(loaded: number, total: number, lastPageSize: number): boolean {
  return lastPageSize > 0 && loaded < total;
}
