import React, {useCallback, useMemo, useState} from "react";
import {Button, FlexElement, Icon, Table, type TableColumn} from "@spica/ui-kit";
import type {BucketType} from "../../store/api/bucketApi";
import EntityCountCell from "./EntityCountCell";
import HealthPill from "./HealthPill";
import BucketOverviewSummary from "./BucketOverviewSummary";
import {
  deriveBucketHealth,
  healthReason,
  type BucketHealthStatus,
} from "./bucketHealth";
import styles from "./Observability.module.scss";
import {nextOverviewSort, sortOverviewBuckets, type OverviewSort, type OverviewSortKey} from "./overviewSort";
import { idOf } from "../../utils/recordKey";

type BucketOverviewListProps = {
  buckets: BucketType[];
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  onSelectBucket: (bucketId: string) => void;
};

const EMPTY_HEALTH: Record<BucketHealthStatus, number> = {
  healthy: 0,
  attention: 0,
  critical: 0,
};

const BucketOverviewList = ({
  buckets,
  isLoading,
  isError,
  onRetry,
  onSelectBucket,
}: BucketOverviewListProps) => {
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [sort, setSort] = useState<OverviewSort | null>(null);

  const toggleSort = useCallback((key: OverviewSortKey) => {
    setSort(prev => nextOverviewSort(prev, key));
  }, []);

  const sortedBuckets = useMemo(
    () => sortOverviewBuckets(buckets, sort, bucket => idOf(bucket), counts),
    [buckets, sort, counts]
  );

  const renderSortHeader = useCallback(
    (label: string, key: OverviewSortKey) => {
      const active = sort?.key === key;
      const state = active ? (sort.direction === 1 ? ", sorted ascending" : ", sorted descending") : "";
      return (
        <button
          type="button"
          className={styles.sortHeader}
          onClick={() => toggleSort(key)}
          aria-label={`Sort by ${label.toLowerCase()}${state}`}
          title={`Sort by ${label.toLowerCase()}`}
        >
          {label}
          {active && <Icon name={sort.direction === 1 ? "arrowUp" : "arrowDown"} size={14} />}
        </button>
      );
    },
    [sort, toggleSort]
  );

  const handleCount = useCallback((bucketId: string, total: number) => {
    setCounts(prev => (prev[bucketId] === total ? prev : {...prev, [bucketId]: total}));
  }, []);

  const summary = useMemo(() => {
    let totalEntities = 0;
    let countedBuckets = 0;
    const healthCounts: Record<BucketHealthStatus, number> = {...EMPTY_HEALTH};

    for (const bucket of buckets) {
      const count = counts[idOf(bucket)!];
      if (typeof count !== "number") continue;
      countedBuckets += 1;
      totalEntities += count;
      healthCounts[deriveBucketHealth(count, bucket)] += 1;
    }

    return {totalEntities, countedBuckets, healthCounts};
  }, [buckets, counts]);

  const columns: TableColumn<BucketType>[] = useMemo(
    () => [
      {
        header: renderSortHeader("Bucket", "title"),
        key: "title",
        width: "320px",
        minWidth: "200px",
        renderCell: ({row}) => (
          <div className={styles.bucketNameCell}>
            <Icon name="bucket" size={16} />
            <span className={styles.bucketName} title={row.title}>{row.title}</span>
          </div>
        ),
      },
      {
        header: renderSortHeader("Entities", "entities"),
        key: "entities",
        width: "160px",
        minWidth: "120px",
        renderCell: ({row}) => (
          <EntityCountCell bucketId={idOf(row)!} onCount={handleCount} />
        ),
      },
      {
        header: <FlexElement>Health</FlexElement>,
        key: "health",
        width: "180px",
        minWidth: "140px",
        renderCell: ({row}) => {
          const count = counts[idOf(row)!];
          if (typeof count !== "number") return <HealthPill status="healthy" loading />;
          const status = deriveBucketHealth(count, row);
          return <HealthPill status={status} title={healthReason(count, row)} />;
        },
      },
      {
        header: (
          <FlexElement dimensionX="fill" alignment="rightCenter" direction="horizontal">
            Profiler
          </FlexElement>
        ),
        key: "actions",
        width: "120px",
        minWidth: "100px",
        renderCell: ({row}) => (
          <FlexElement dimensionX="fill" alignment="rightCenter" direction="horizontal">
            <Button
              variant="icon"
              color="default"
              aria-label={`Open profiler for ${row.title}`}
              onClick={() => onSelectBucket(idOf(row)!)}
            >
              <Icon name="chevronRight" />
            </Button>
          </FlexElement>
        ),
      },
    ],
    [counts, handleCount, onSelectBucket, renderSortHeader]
  );

  return (
    <div className={styles.bucketOverview}>
      <div className={styles.header}>
        <Icon name="filterCenterFocus" size={18} />
        <span className={styles.title}>Bucket Observability</span>
        <FlexElement dimensionX="fill" alignment="rightCenter" direction="horizontal">
          <Button
            shape="chip"
            variant="outlined"
            color="default"
            onClick={onRetry}
            disabled={isLoading}
            aria-label="Refresh buckets"
            title="Refresh buckets"
          >
            <Icon name="refresh" size={16} />
          </Button>
        </FlexElement>
      </div>

      {!isLoading && !isError && buckets.length > 0 && (
        <BucketOverviewSummary
          totalBuckets={buckets.length}
          totalEntities={summary.totalEntities}
          countedBuckets={summary.countedBuckets}
          healthCounts={summary.healthCounts}
        />
      )}

      <div className={styles.body}>
        {isError ? (
          <div className={styles.stateMessage}>
            <Icon name="help" size={28} />
            <span className={styles.stateTitle}>Failed to load buckets</span>
            <span className={styles.stateHint}>
              The bucket list request did not complete. The server may be unreachable.
            </span>
            <Button onClick={onRetry}>
              <Icon name="refresh" size={14} />
              Retry
            </Button>
          </div>
        ) : (
          <Table
            columns={columns}
            data={sortedBuckets}
            loading={isLoading}
            skeletonRowCount={8}
            onRowClick={({row}) => onSelectBucket(idOf(row)!)}
            emptyState={{
              title: "No buckets",
              description: "There are no buckets to observe yet. Create one to get started.",
            }}
          />
        )}
      </div>
    </div>
  );
};

export default BucketOverviewList;
