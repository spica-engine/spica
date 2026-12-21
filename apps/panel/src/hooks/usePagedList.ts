import {useCallback, useEffect, useRef, useState} from "react";
import type {SystemRecord} from "../utils/recordKey";
import {computeHasMore, mergePage} from "./pagedList";

interface UsePagedListOptions<T> {
  page: T[] | undefined;
  total?: number;
  isFetching: boolean;
  pageSize: number;
  queryKey: string;
  skip: number;
  setSkip: React.Dispatch<React.SetStateAction<number>>;
}

export function usePagedList<T extends SystemRecord>({
  page,
  total,
  isFetching,
  pageSize,
  queryKey,
  skip,
  setSkip
}: UsePagedListOptions<T>) {
  const [items, setItems] = useState<T[]>([]);
  const [lastPageLength, setLastPageLength] = useState<number | undefined>(undefined);
  const previousKeyRef = useRef(queryKey);
  const requestedSkipRef = useRef<number | null>(null);

  useEffect(() => {
    if (previousKeyRef.current === queryKey) return;
    previousKeyRef.current = queryKey;
    requestedSkipRef.current = null;
    setItems([]);
    setLastPageLength(undefined);
    setSkip(0);
  }, [queryKey, setSkip]);

  useEffect(() => {
    if (!page) return;
    setItems(previous => mergePage(previous, page, skip));
    setLastPageLength(page.length);
  }, [page, skip]);

  useEffect(() => {
    if (!isFetching) requestedSkipRef.current = null;
  }, [isFetching]);

  const hasMore = computeHasMore(items.length, total, lastPageLength, pageSize);

  const loadMore = useCallback(() => {
    if (isFetching || !hasMore) return;
    const next = skip + pageSize;
    if (requestedSkipRef.current === next) return;
    requestedSkipRef.current = next;
    setSkip(next);
  }, [hasMore, isFetching, pageSize, setSkip, skip]);

  const reset = useCallback(() => {
    requestedSkipRef.current = null;
    setSkip(0);
  }, [setSkip]);

  return {
    items,
    total: total ?? (hasMore ? undefined : items.length),
    hasMore,
    isFetchingMore: isFetching && skip > 0,
    loadMore,
    reset
  };
}
