import React, {useCallback, useMemo, useEffect, useRef} from "react";
import {skipToken} from "@reduxjs/toolkit/query/react";
import {useLocation, useNavigate, useSearchParams} from "react-router-dom";
import {useGetBucketsQuery, useGetBucketDataProfileQuery} from "../../store/api/bucketApi";
import ProfilerTable from "../../components/organisms/profiler-table/ProfilerTable";
import {useProfilerInfiniteList} from "../../hooks/useProfilerInfiniteList";
import {
  createProfilerFilterDefaultValues,
  parseProfilerFilter,
  serializeProfilerFilter
} from "../../utils/profilerFilter";
import ObservabilityActionBar from "../../components/molecules/observability-action-bar/ObservabilityActionBar";
import BucketOverviewList from "./BucketOverviewList";
import bucketStyles from "../bucket/Bucket.module.scss";
import styles from "../shared/EntityPage.module.scss";
import { idOf } from "../../utils/recordKey";

const PAGE_SIZE = 20;
const BUCKET_PARAM = "bucket";
// The filter and sort order live in the URL too, so a profiler view can be shared or reloaded.
const FILTER_PARAM = "filter";
const SORT_PARAM = "sort";

const ObservabilityBucket = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const bucketId = searchParams.get(BUCKET_PARAM) ?? undefined;
  const profiler = useProfilerInfiniteList(PAGE_SIZE, {
    filter: parseProfilerFilter(searchParams.get(FILTER_PARAM)),
    sortOrder: searchParams.get(SORT_PARAM) === "asc" ? 1 : -1
  });

  const {
    data: buckets = [],
    isLoading: bucketsLoading,
    isError: bucketsError,
    refetch: refetchBuckets,
  } = useGetBucketsQuery();

  const {data, isLoading, isFetching, isError, refetch} = useGetBucketDataProfileQuery(
    bucketId ? {...profiler.queryParams, bucketId} : skipToken,
    {refetchOnMountOrArgChange: true}
  );

  const emptyMessage = "Profiler is empty for this bucket";

  const emptyHint =
    "The request succeeded but returned no entries. This bucket has no recorded operations yet, or database profiling is turned off on the server.";

  useEffect(() => {
    profiler.onQueryResult(data, isFetching, profiler.skip);
  }, [data, isFetching, profiler.skip]);

  // Switching to another bucket starts from a clean filter; the first render keeps the URL's.
  const previousBucketId = useRef(bucketId);
  useEffect(() => {
    if (previousBucketId.current === bucketId) return;
    previousBucketId.current = bucketId;
    profiler.handleFilterChange(createProfilerFilterDefaultValues());
  }, [bucketId, profiler.handleFilterChange]);

  useEffect(() => {
    if (!bucketId) return;
    const filterText = serializeProfilerFilter(profiler.filter);
    const sortText = profiler.sortOrder === 1 ? "asc" : null;
    if (
      (searchParams.get(FILTER_PARAM) ?? null) === filterText &&
      (searchParams.get(SORT_PARAM) ?? null) === sortText
    ) {
      return;
    }
    const next = new URLSearchParams(searchParams);
    if (filterText) next.set(FILTER_PARAM, filterText);
    else next.delete(FILTER_PARAM);
    if (sortText) next.set(SORT_PARAM, sortText);
    else next.delete(SORT_PARAM);
    setSearchParams(next, {replace: true, state: location.state});
    // Only the profiler state drives this; searchParams is read, not watched.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bucketId, profiler.filter, profiler.sortOrder]);

  const handleSelectBucket = useCallback(
    (value: string) => {
      setSearchParams({[BUCKET_PARAM]: value}, {state: {fromOverview: true}});
    },
    [setSearchParams]
  );

  const handleBack = useCallback(() => {
    if ((location.state as {fromOverview?: boolean} | null)?.fromOverview) {
      navigate(-1);
      return;
    }
    setSearchParams({}, {replace: true});
  }, [location.state, navigate, setSearchParams]);

  const selectedBucketTitle = useMemo(
    () => buckets.find(b => idOf(b) === bucketId)?.title ?? bucketId,
    [buckets, bucketId]
  );

  if (!bucketId) {
    return (
      <div className={bucketStyles.container}>
        <BucketOverviewList
          buckets={buckets}
          isLoading={bucketsLoading}
          isError={bucketsError}
          onRetry={refetchBuckets}
          onSelectBucket={handleSelectBucket}
        />
      </div>
    );
  }

  return (
    <div className={bucketStyles.container}>
      <ObservabilityActionBar
        title="Bucket Profiler"
        subtitle={`— ${selectedBucketTitle}`}
        filter={profiler.filter}
        isFetching={isFetching}
        onFilterChange={profiler.handleFilterChange}
        onRefetch={refetch}
        onBack={handleBack}
      />

      <div className={styles.scrollContainer}>
        <ProfilerTable
          entries={profiler.allEntries}
          isLoading={isLoading && profiler.skip === 0}
          isFetching={isFetching}
          hasMore={profiler.hasMore}
          onLoadMore={profiler.handleLoadMore}
          scrollContainerId="bucket-profiler-scroll"
          sortOrder={profiler.sortOrder}
          onToggleSort={profiler.handleToggleSort}
          isError={isError}
          emptyMessage={emptyMessage}
          emptyHint={emptyHint}
        />
      </div>
    </div>
  );
};

export default ObservabilityBucket;
