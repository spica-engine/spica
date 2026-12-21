const collator = new Intl.Collator(undefined, {numeric: true, sensitivity: "base"});

export function naturalCompare(a: string, b: string): number {
  return collator.compare(a ?? "", b ?? "");
}

export function naturalSortBy<T>(items: readonly T[], key: (item: T) => string): T[] {
  return [...items].sort((a, b) => naturalCompare(key(a), key(b)));
}
