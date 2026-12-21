import {idOf, type SystemRecord} from "../utils/recordKey";

export function mergePage<T extends SystemRecord>(previous: T[], page: T[], skip: number): T[] {
  if (skip === 0) return page;
  const seen = new Set(previous.map(item => idOf(item)));
  return [...previous, ...page.filter(item => !seen.has(idOf(item)))];
}

export function computeHasMore(
  loadedCount: number,
  total: number | undefined,
  lastPageLength: number | undefined,
  pageSize: number
): boolean {
  if (total !== undefined) return loadedCount < total;
  return lastPageLength !== undefined && lastPageLength >= pageSize;
}
