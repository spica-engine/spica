export type OverviewSortKey = "title" | "entities";
export type OverviewSortDirection = 1 | -1;

export type OverviewSort = {
  key: OverviewSortKey;
  direction: OverviewSortDirection;
};

type SortableBucket = {title?: string};

const titleCollator = new Intl.Collator(undefined, {numeric: true, sensitivity: "base"});

export function sortOverviewBuckets<T extends SortableBucket>(
  buckets: T[],
  sort: OverviewSort | null,
  idOf: (bucket: T) => string | undefined,
  counts: Record<string, number>
): T[] {
  if (!sort) return buckets;
  const sorted = [...buckets];
  sorted.sort((a, b) => {
    if (sort.key === "title") {
      return titleCollator.compare(a.title ?? "", b.title ?? "") * sort.direction;
    }
    const countA = counts[idOf(a) ?? ""];
    const countB = counts[idOf(b) ?? ""];
    const knownA = typeof countA === "number";
    const knownB = typeof countB === "number";
    if (!knownA || !knownB) return knownA === knownB ? 0 : knownA ? -1 : 1;
    return (countA - countB) * sort.direction;
  });
  return sorted;
}

export function nextOverviewSort(current: OverviewSort | null, key: OverviewSortKey): OverviewSort | null {
  if (!current || current.key !== key) return {key, direction: key === "entities" ? -1 : 1};
  const initial = key === "entities" ? -1 : 1;
  if (current.direction === initial) return {key, direction: (initial * -1) as OverviewSortDirection};
  return null;
}
