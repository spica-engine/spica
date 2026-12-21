export const DEFAULT_ROW_HEIGHT = 37;
export const OVERSCAN_ROWS = 8;

export function visibleRowRange(
  rowCount: number,
  scrollTop: number,
  viewportHeight: number,
  rowHeight: number,
  overscan = OVERSCAN_ROWS
): {start: number; end: number} {
  if (rowCount <= 0 || rowHeight <= 0) return {start: 0, end: 0};
  const visibleCount = Math.ceil(Math.max(viewportHeight, rowHeight) / rowHeight);
  const first = Math.max(0, Math.min(Math.floor(Math.max(0, scrollTop) / rowHeight), rowCount - visibleCount));
  const last = first + visibleCount;
  const start = Math.max(0, Math.min(rowCount, first - overscan));
  const end = Math.max(start, Math.min(rowCount, last + overscan));
  return {start, end};
}
