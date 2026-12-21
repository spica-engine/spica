export type SortSpec = Record<string, 1 | -1>;

export function withTiebreaker(sort: SortSpec | null | undefined, keyField: string): SortSpec {
  const base: SortSpec = sort && Object.keys(sort).length ? {...sort} : {};
  if (keyField in base) return base;
  const fields = Object.values(base);
  const direction: 1 | -1 = fields.length ? fields[fields.length - 1] : -1;
  return {...base, [keyField]: direction};
}

export function encodeSort(sort: SortSpec | null | undefined): string {
  if (!sort) return "";
  return Object.entries(sort)
    .map(([field, direction]) => `${field}:${direction === 1 ? "asc" : "desc"}`)
    .join(",");
}

export function decodeSort(raw: string | null | undefined): SortSpec | null {
  if (!raw) return null;
  const sort: SortSpec = {};
  for (const part of raw.split(",")) {
    const separator = part.lastIndexOf(":");
    if (separator <= 0) continue;
    const field = part.slice(0, separator).trim();
    const direction = part.slice(separator + 1).trim().toLowerCase();
    if (!field || (direction !== "asc" && direction !== "desc")) continue;
    sort[field] = direction === "asc" ? 1 : -1;
  }
  return Object.keys(sort).length ? sort : null;
}
