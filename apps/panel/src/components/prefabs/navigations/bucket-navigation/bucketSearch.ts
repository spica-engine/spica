export const foldForSearch = (text: string): string =>
  text
    .replace(/[İIı]/g, "i")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

export const matchesBucketSearch = (title: string, query: string): boolean =>
  foldForSearch(title).includes(foldForSearch(query.trim()));

type Ordered = {order?: number; title: string};

export const sortBucketsForNavigation = <T extends Ordered>(buckets: T[]): T[] =>
  [...buckets].sort((a, b) => {
    const orderA = typeof a.order === "number" ? a.order : Number.MAX_SAFE_INTEGER;
    const orderB = typeof b.order === "number" ? b.order : Number.MAX_SAFE_INTEGER;
    if (orderA !== orderB) return orderA - orderB;
    return a.title.localeCompare(b.title);
  });

export const neighborAfterRemoval = <T>(items: T[], removedIndex: number): T | undefined =>
  removedIndex < 0 ? undefined : items[removedIndex + 1] ?? items[removedIndex - 1];

export const hasDuplicateTitle = (
  title: string,
  buckets: {title: string; _id?: string; id?: string}[],
  ownId?: string
): boolean => {
  const normalized = foldForSearch(title.trim());
  if (!normalized) return false;
  return buckets.some(bucket => {
    const id = bucket._id ?? bucket.id;
    return id !== ownId && foldForSearch((bucket.title ?? "").trim()) === normalized;
  });
};
