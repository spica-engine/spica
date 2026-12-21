import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Button, FlexElement, type TableColumn } from "@spica/ui-kit";
import debounce from "lodash/debounce";
import { useGetActivitiesQuery, type Activity, type ActivityOptions } from "../../store/api";
import { useGetBucketsQuery } from "../../store/api/bucketApi";
import { useGetFunctionsQuery } from "../../store/api/functionApi";
import PagedTable from "../../components/organisms/paged-table/PagedTable";
import { usePagedList } from "../../hooks/usePagedList";
import {
  ACTION_TYPE_OPTIONS,
  ACTIVITY_MODULE_OPTIONS,
  formatActivityAction,
  shortId,
  toDateRange,
  type ResourceNameLookup
} from "./activityUtils";
import styles from "./Activities.module.scss";
import ActivityResource from "./ActivityResource";
import actionBarStyles from "../../components/molecules/bucket-action-bar/BucketActionBar.module.scss";
import wrapStyles from "../../components/molecules/access-action-bar/AccessActionBar.module.scss";
import sharedStyles from "../shared/EntityPage.module.scss";
import bucketStyles from "../bucket/Bucket.module.scss";
import { idOf } from "../../utils/recordKey";

const PAGE_SIZE = 20;
const IDENTIFIER_DEBOUNCE_TIME = 400;

function formatTimestamp(value?: string) {
  if (!value) return "-";
  return new Date(value).toLocaleString("en-US", {
    month: "2-digit",
    day: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit"
  });
}

const Activities = () => {
  const [skip, setSkip] = useState(0);
  const [identifierInput, setIdentifierInput] = useState("");
  const [identifier, setIdentifier] = useState("");
  const [action, setAction] = useState("");
  const [module, setModule] = useState("");
  const [beginDate, setBeginDate] = useState("");
  const [endDate, setEndDate] = useState("");

  const debouncedSetIdentifier = useMemo(
    () => debounce((value: string) => setIdentifier(value.trim()), IDENTIFIER_DEBOUNCE_TIME),
    []
  );
  useEffect(() => () => debouncedSetIdentifier.cancel(), [debouncedSetIdentifier]);

  const dateRange = useMemo(() => toDateRange(beginDate, endDate), [beginDate, endDate]);

  const filters = useMemo<ActivityOptions>(
    () => ({
      ...(identifier ? { identifier } : {}),
      ...(action ? { action: Number(action) } : {}),
      ...(module ? { resource: [module] } : {}),
      ...dateRange
    }),
    [identifier, action, module, dateRange]
  );
  const hasFilters = Object.keys(filters).length > 0;

  const { currentData: page, isLoading, isFetching } = useGetActivitiesQuery(
    { ...filters, limit: PAGE_SIZE, skip },
    { refetchOnMountOrArgChange: true }
  );

  const { items, total, hasMore, isFetchingMore, loadMore } = usePagedList<Activity>({
    page,
    isFetching,
    pageSize: PAGE_SIZE,
    queryKey: JSON.stringify(filters),
    skip,
    setSkip
  });

  const { data: buckets } = useGetBucketsQuery();
  const { data: functions } = useGetFunctionsQuery();

  const lookupName = useCallback<ResourceNameLookup>(
    (kind, id) => {
      if (kind === "bucket") {
        return (buckets ?? []).find(bucket => idOf(bucket) === id)?.title;
      }
      const list = Array.isArray(functions) ? functions : functions?.data ?? [];
      return list.find(fn => idOf(fn) === id)?.name;
    },
    [buckets, functions]
  );

  const clearFilters = useCallback(() => {
    debouncedSetIdentifier.cancel();
    setIdentifierInput("");
    setIdentifier("");
    setAction("");
    setModule("");
    setBeginDate("");
    setEndDate("");
  }, [debouncedSetIdentifier]);

  const columns = useMemo<TableColumn<Activity>[]>(
    () => [
      {
        header: <FlexElement>Created</FlexElement>,
        key: "created_at",
        width: "190px",
        minWidth: "170px",
        renderCell: ({ row }) => <span>{formatTimestamp(row.created_at)}</span>
      },
      {
        header: <FlexElement>Identifier</FlexElement>,
        key: "identifier",
        width: "200px",
        minWidth: "140px",
        renderCell: ({ row }) => {
          const who = row.identifier ?? row.username;
          return (
            <span className={sharedStyles.ellipsisCell} title={who}>
              {who ?? "-"}
            </span>
          );
        }
      },
      {
        header: <FlexElement>Action</FlexElement>,
        key: "action",
        width: "130px",
        minWidth: "110px",
        renderCell: ({ row }) => <span>{formatActivityAction(row.action)}</span>
      },
      {
        header: <FlexElement>Resource</FlexElement>,
        key: "resource",
        width: "420px",
        minWidth: "240px",
        renderCell: ({ row }) => (
          <ActivityResource
            activity={row}
            buckets={buckets}
            lookupName={lookupName}
            className={sharedStyles.ellipsisCell}
            linkClassName={styles.resourceLink}
          />
        )
      },
      {
        header: <FlexElement>#</FlexElement>,
        key: "recordId",
        width: "110px",
        minWidth: "90px",
        renderCell: ({ row }) => (
          <span className={`${sharedStyles.ellipsisCell} ${styles.muted}`} title={idOf(row)}>
            {shortId(idOf(row))}
          </span>
        )
      }
    ],
    [lookupName, buckets]
  );

  return (
    <div className={bucketStyles.container}>
      <div className={`${actionBarStyles.container} ${wrapStyles.container}`}>
        <div className={`${actionBarStyles.toolbarLeft} ${wrapStyles.left} ${styles.filters}`}>
          <input
            className={styles.control}
            type="search"
            placeholder="Identifier (exact)"
            aria-label="Filter by exact identifier"
            value={identifierInput}
            onChange={e => {
              setIdentifierInput(e.target.value);
              debouncedSetIdentifier(e.target.value);
            }}
            onKeyDown={e => {
              if (e.key === "Enter") debouncedSetIdentifier.flush();
            }}
          />
          <select
            className={styles.control}
            aria-label="Filter by action"
            value={action}
            onChange={e => setAction(e.target.value)}
          >
            <option value="">All actions</option>
            {ACTION_TYPE_OPTIONS.map(option => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <select
            className={styles.control}
            aria-label="Filter by module"
            value={module}
            onChange={e => setModule(e.target.value)}
          >
            <option value="">All modules</option>
            {ACTIVITY_MODULE_OPTIONS.map(option => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <label className={styles.dateLabel}>
            From
            <input
              className={styles.control}
              type="date"
              value={beginDate}
              max={endDate || undefined}
              onChange={e => setBeginDate(e.target.value)}
            />
          </label>
          <label className={styles.dateLabel}>
            To
            <input
              className={styles.control}
              type="date"
              value={endDate}
              min={beginDate || undefined}
              onChange={e => setEndDate(e.target.value)}
            />
          </label>
          {(hasFilters || identifierInput) && (
            <Button variant="text" color="default" onClick={clearFilters}>
              Clear filters
            </Button>
          )}
        </div>
      </div>

      <PagedTable<Activity>
        columns={columns}
        data={items}
        loading={isLoading}
        skeletonRowCount={10}
        totalCount={total}
        hasMore={hasMore}
        isFetchingMore={isFetchingMore}
        onLoadMore={loadMore}
        itemNoun="activities"
        emptyState={
          hasFilters
            ? {
                title: "No activities match",
                description: "No activity matches the current filters.",
                actions: (
                  <Button variant="outlined" color="default" onClick={clearFilters}>
                    Clear filters
                  </Button>
                )
              }
            : {
                title: "No activities found",
                description: "There are no activities to show."
              }
        }
      />
    </div>
  );
};

export default Activities;
