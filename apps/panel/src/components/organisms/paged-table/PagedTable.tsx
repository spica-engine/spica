import {useRef} from "react";
import {Button, Table, type TableProps} from "@spica/ui-kit";
import {useTableReachBottom} from "../../../hooks/useTableReachBottom";
import styles from "./PagedTable.module.scss";

export type PagedTableProps<TRow> = TableProps<TRow> & {
  totalCount?: number;
  hasMore: boolean;
  isFetchingMore: boolean;
  onLoadMore: () => void;
  itemNoun?: string;
  stickyLastColumn?: boolean;
};

function PagedTable<TRow>({
  totalCount,
  hasMore,
  isFetchingMore,
  onLoadMore,
  itemNoun,
  stickyLastColumn = false,
  tableClassName,
  ...tableProps
}: PagedTableProps<TRow>) {
  const containerRef = useRef<HTMLDivElement>(null);
  const loadedCount = tableProps.data.length;

  useTableReachBottom(containerRef, {
    hasMore,
    isFetching: isFetchingMore,
    itemCount: loadedCount,
    onLoadMore
  });

  const showStatus = !tableProps.loading && loadedCount > 0;

  return (
    <div className={styles.root}>
      <div
        ref={containerRef}
        className={`${styles.tableContainer} ${stickyLastColumn ? styles.stickyLastColumn : ""}`}
      >
        <Table<TRow> {...tableProps} tableClassName={tableClassName} />
      </div>
      {showStatus && (
        <div className={styles.statusBar} role="status" aria-live="polite">
          <span>
            Showing {loadedCount}
            {totalCount !== undefined ? ` of ${totalCount}` : ""}
            {itemNoun ? ` ${itemNoun}` : ""}
          </span>
          {isFetchingMore && <span className={styles.loadingMore}>Loading more…</span>}
          {hasMore && !isFetchingMore && (
            <Button variant="text" color="default" className={styles.loadMore} onClick={onLoadMore}>
              Load more
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

export default PagedTable;
