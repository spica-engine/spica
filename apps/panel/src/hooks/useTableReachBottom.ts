import {useEffect, useLayoutEffect, useRef, type RefObject} from "react";

const REACH_BOTTOM_TOLERANCE = 48;

interface UseTableReachBottomOptions {
  hasMore: boolean;
  isFetching: boolean;
  itemCount: number;
  onLoadMore: () => void;
}

export function useTableReachBottom(
  containerRef: RefObject<HTMLElement | null>,
  {hasMore, isFetching, itemCount, onLoadMore}: UseTableReachBottomOptions
) {
  const onLoadMoreRef = useRef(onLoadMore);
  useLayoutEffect(() => {
    onLoadMoreRef.current = onLoadMore;
  });
  const requestedAtRef = useRef<number | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || !hasMore || isFetching || itemCount === 0) return;
    const area =
      container.querySelector<HTMLElement>('[class*="tableArea"]') ?? container;

    const check = () => {
      if (requestedAtRef.current === itemCount) return;
      if (area.scrollHeight - area.scrollTop - area.clientHeight <= REACH_BOTTOM_TOLERANCE) {
        requestedAtRef.current = itemCount;
        onLoadMoreRef.current();
      }
    };

    area.addEventListener("scroll", check, {passive: true});
    const frame = requestAnimationFrame(check);
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(check);
    observer?.observe(area);
    if (area.firstElementChild) observer?.observe(area.firstElementChild);

    return () => {
      area.removeEventListener("scroll", check);
      cancelAnimationFrame(frame);
      observer?.disconnect();
    };
  }, [containerRef, hasMore, isFetching, itemCount]);
}
