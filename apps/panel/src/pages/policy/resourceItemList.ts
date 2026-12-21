export type ResourceListEntry<TItem> = {
  item: TItem;
  id: string;
  label: string;
  hint?: string;
};

const ID_HINT_LENGTH = 6;

export function buildResourceListEntries<TItem>(
  items: TItem[],
  getId: (item: TItem) => string,
  getLabel: (item: TItem) => string
): ResourceListEntry<TItem>[] {
  const labelCounts = new Map<string, number>();
  items.forEach(item => {
    const key = getLabel(item).trim().toLocaleLowerCase();
    labelCounts.set(key, (labelCounts.get(key) ?? 0) + 1);
  });

  return items.map(item => {
    const id = getId(item);
    const label = getLabel(item);
    const isDuplicate = (labelCounts.get(label.trim().toLocaleLowerCase()) ?? 0) > 1;
    return {
      item,
      id,
      label,
      hint: isDuplicate && id ? `…${id.slice(-ID_HINT_LENGTH)}` : undefined
    };
  });
}

export function filterResourceListEntries<TItem>(
  entries: ResourceListEntry<TItem>[],
  query: string
): ResourceListEntry<TItem>[] {
  const normalized = query.trim().toLocaleLowerCase();
  if (!normalized) return entries;
  return entries.filter(
    entry =>
      entry.label.toLocaleLowerCase().includes(normalized) ||
      entry.id.toLocaleLowerCase().includes(normalized)
  );
}
