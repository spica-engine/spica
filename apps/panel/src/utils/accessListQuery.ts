import {escapeRegex} from "./storageQuery";
import type {FilterInput} from "./serializeFilter";

export function buildSearchFilter(
  field: string,
  search: string,
  extra: FilterInput | null
): FilterInput | null {
  const term = search.trim();
  const searchClause = term ? {[field]: {$regex: escapeRegex(term), $options: "i"}} : null;
  if (!searchClause) return extra;
  if (!extra) return searchClause;
  if (typeof extra === "string") return extra;
  return {$and: [extra, searchClause]};
}

export function matchesSearch(search: string, ...values: (string | undefined)[]): boolean {
  const term = search.trim().toLowerCase();
  if (!term) return true;
  return values.some(value => value?.toLowerCase().includes(term));
}
