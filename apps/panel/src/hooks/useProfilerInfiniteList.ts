import {useState, useCallback, useMemo} from "react";
import type {ProfilerEntry} from "../store/api/userApi";
import {
  buildProfilerFilterQuery,
  createProfilerFilterDefaultValues,
  type ProfilerFilterValues,
} from "../utils/profilerFilter";

export type ProfilerQueryParams = {
  limit: number;
  skip: number;
  sort: Record<string, 1 | -1>;
  filter?: Record<string, any>;
};

export function useProfilerInfiniteList(
  pageSize: number,
  initial?: {filter?: ProfilerFilterValues; sortOrder?: 1 | -1}
) {
  const [skip, setSkip] = useState(0);
  const [allEntries, setAllEntries] = useState<ProfilerEntry[]>([]);
  // Starts false so the infinite-scroll loader never spins before a full first
  // page has actually loaded (empty/no-selection states must not show a spinner).
  const [hasMore, setHasMore] = useState(false);
  const [filter, setFilter] = useState<ProfilerFilterValues>(
    () => initial?.filter ?? createProfilerFilterDefaultValues()
  );
  const [sortOrder, setSortOrder] = useState<1 | -1>(initial?.sortOrder ?? -1);

  const filterQuery = useMemo(() => buildProfilerFilterQuery(filter), [filter]);

  const queryParams = useMemo(
    (): ProfilerQueryParams => ({
      limit: pageSize,
      skip,
      sort: {ts: sortOrder},
      ...(filterQuery ? {filter: filterQuery} : {}),
    }),
    [pageSize, skip, sortOrder, filterQuery]
  );

  /**
   * Call this in a useEffect in the consuming component to accumulate pages.
   * Pass skip as a parameter so this callback stays stable (no skip in its deps).
   */
  const onQueryResult = useCallback(
    (data: ProfilerEntry[] | undefined, isFetching: boolean, currentSkip: number) => {
      if (isFetching || data === undefined) return;
      if (currentSkip === 0) {
        setAllEntries(data);
      } else {
        setAllEntries(prev => [...prev, ...data]);
      }
      setHasMore(data.length >= pageSize);
    },
    [pageSize]
  );

  const handleFilterChange = useCallback((value: ProfilerFilterValues) => {
    setFilter(value);
    setSkip(0);
    setAllEntries([]);
    setHasMore(false);
  }, []);

  const handleToggleSort = useCallback(() => {
    setSortOrder(prev => (prev === -1 ? 1 : -1));
    setSkip(0);
    setAllEntries([]);
    setHasMore(false);
  }, []);

  const handleLoadMore = useCallback(() => {
    setSkip(prev => prev + pageSize);
  }, [pageSize]);

  return {
    allEntries,
    hasMore,
    skip,
    queryParams,
    filter,
    sortOrder,
    onQueryResult,
    handleFilterChange,
    handleToggleSort,
    handleLoadMore,
  };
}
