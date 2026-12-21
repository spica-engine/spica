export interface PolicyOption {
  id: string;
  label: string;
}

export function filterPolicyOptions(options: PolicyOption[], query: string): PolicyOption[] {
  const term = query.trim().toLowerCase();
  if (!term) return options;
  return options.filter(
    option => option.label.toLowerCase().includes(term) || option.id.toLowerCase().includes(term)
  );
}

export function addPolicies(selected: string[], ids: string[]): string[] {
  const set = new Set(selected);
  return [...selected, ...ids.filter(id => !set.has(id))];
}

export function removePolicies(selected: string[], ids: string[]): string[] {
  const set = new Set(ids);
  return selected.filter(id => !set.has(id));
}
