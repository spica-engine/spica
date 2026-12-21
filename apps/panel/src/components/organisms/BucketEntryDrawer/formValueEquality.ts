/**
 * Structural equality for entry form values. Inputs often re-emit the value they
 * were given (on mount, or when a parent re-renders); treating that as an edit
 * marks an untouched entry dirty. Key order is ignored; Dates compare by time.
 */
export const isSameFormValue = (a: unknown, b: unknown): boolean => {
  if (Object.is(a, b)) return true;
  if (a instanceof Date || b instanceof Date) {
    return a instanceof Date && b instanceof Date && a.getTime() === b.getTime();
  }
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) {
    const other = b as unknown[];
    return a.length === other.length && a.every((item, i) => isSameFormValue(item, other[i]));
  }
  const left = a as Record<string, unknown>;
  const right = b as Record<string, unknown>;
  // An absent key and an explicit `undefined` are the same form state.
  const keys = new Set([...Object.keys(left), ...Object.keys(right)]);
  for (const key of keys) {
    if (!isSameFormValue(left[key], right[key])) return false;
  }
  return true;
};
