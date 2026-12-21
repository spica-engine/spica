import {idOf, pickId} from "../../../utils/recordKey";
import {type FC, memo, useEffect, useState, useCallback, useMemo, useRef, type ChangeEvent} from "react";
import styles from "./StorageFileSelect.module.scss";
import {Modal, type TypeFile} from "@spica/ui-kit";
import type {TypeFilterValue} from "../../../utils/storageFilter";
import {type TypeSortProp} from "./sort-popover-content/SortPopoverContent";
import StorageModalHeading from "./storage-modal-heading/StorageModalHeading";
import StorageFileCardSkeleton from "./storage-file-card-skeleton/StorageFileCardSkeleton";
import {
  useGetStorageItemsQuery,
  useUploadFilesMutation,
  type Storage,
  type StorageOptions
} from "../../../store/api/storageApi";
import {convertQuickDateToRange, convertToBytes} from "../../../utils/storage";
import useStorage from "../../../hooks/useStorage";
import AuthorizedStorageFileCard from "../../molecules/authoized-storage-file-card/AuthorizedStorageFileCard";
import {useEngine} from "../../../hooks/useEngine";
import {useDialogKeyboard} from "../../../hooks/useDialogKeyboard";
import {naturalCompare} from "../../../utils/naturalCompare";
import {middleTruncate} from "../../../utils/middleTruncate";
import {
  allOf,
  anyOf,
  compileStorageClause,
  escapeRegex,
  matchesName,
  nameEndsWithSlash,
  type StorageClause
} from "../../../utils/storageQuery";
import {hasMorePages, mergePage} from "./pagination";

type TypeStorageFileSelect = {
  className?: string;
  isOpen?: boolean;
  onClose?: () => void;
  onFileSelect?: (file: Storage) => void;
  mimeTypePrefix?: string;
};

enum SORTS {
  NAME_DESC = "name_desc",
  NAME_ASC = "name_asc",
  DATE_DESC = "date_desc",
  DATE_ASC = "date_asc"
}

const ITEMS_PER_PAGE = 20;

const SORT_MAP: Record<TypeSortProp, Record<string, 1 | -1>> = {
  [SORTS.NAME_ASC]: {name: 1},
  [SORTS.NAME_DESC]: {name: -1},
  [SORTS.DATE_ASC]: {created_at: 1},
  [SORTS.DATE_DESC]: {created_at: -1}
};

const fileKey = (file: TypeFile) => idOf(file) ?? file.name;

const StorageFileSelect: FC<TypeStorageFileSelect> = ({isOpen = false, onClose, onFileSelect, mimeTypePrefix}) => {
  const [directory, setDirectory] = useState(["/"]);
  const [data, setData] = useState<TypeFile[]>([]);
  const [skip, setSkip] = useState(0);
  const [hasNextPage, setHasNextPage] = useState(true);
  const [knownTotal, setKnownTotal] = useState(0);
  const [searchTerm, setSearchTerm] = useState("");
  const [sortBy, setSortBy] = useState<TypeSortProp>(SORTS.NAME_ASC);
  const [activeFilter, setActiveFilter] = useState<TypeFilterValue | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const {convertStorageToTypeFile, buildDirectoryClause} = useStorage();
  const engine = useEngine();
  const [uploadFiles, {isLoading: isUploading}] = useUploadFilesMutation();

  const containerRef = useRef<HTMLDivElement>(null);
  const uploadInputRef = useRef<HTMLInputElement>(null);
  const dialogRef = useMemo(
    () => ({
      get current() {
        return containerRef.current?.parentElement ?? null;
      }
    }),
    []
  );

  const directoryPath = directory.length === 1 ? "" : directory.slice(1).join("");

  const activeClauses = useMemo((): StorageClause[] => {
    if (!activeFilter) return [];

    const clauses: StorageClause[] = [];

    if (activeFilter.type && activeFilter.type.length > 0) {
      const typeRegex = activeFilter.type.map(type => `\\.${type}$`).join("|");
      clauses.push(allOf([nameEndsWithSlash(), matchesName(`(${typeRegex})`, true)])!);
    }

    if (activeFilter.fileSize.min.value !== null || activeFilter.fileSize.max.value !== null) {
      const minBytes =
        activeFilter.fileSize.min.value !== null
          ? convertToBytes(activeFilter.fileSize.min.value, activeFilter.fileSize.min.unit)
          : null;
      const maxBytes =
        activeFilter.fileSize.max.value !== null
          ? convertToBytes(activeFilter.fileSize.max.value, activeFilter.fileSize.max.unit)
          : null;

      if (minBytes !== null || maxBytes !== null) {
        clauses.push(
          allOf([
            nameEndsWithSlash(),
            {
              kind: "range",
              field: "content.size",
              ...(minBytes !== null ? {gte: minBytes} : {}),
              ...(maxBytes !== null ? {lte: maxBytes} : {})
            }
          ])!
        );
      }
    }

    let dateRange = null;
    if (activeFilter.quickdate) {
      dateRange = convertQuickDateToRange(activeFilter.quickdate);
    } else if (activeFilter.dateRange.from || activeFilter.dateRange.to) {
      dateRange = {
        from: activeFilter.dateRange.from ? new Date(activeFilter.dateRange.from) : null,
        to: activeFilter.dateRange.to ? new Date(activeFilter.dateRange.to) : null
      };
    }

    if (dateRange && (dateRange.from || dateRange.to)) {
      clauses.push({
        kind: "range",
        field: "created_at",
        ...(dateRange.from ? {gte: dateRange.from.toISOString()} : {}),
        ...(dateRange.to ? {lte: dateRange.to.toISOString()} : {})
      });
    }

    return clauses;
  }, [activeFilter]);

  const baseClauses = useMemo(() => {
    const clauses: StorageClause[] = [buildDirectoryClause(directory)];
    if (searchTerm) clauses.push(matchesName(escapeRegex(searchTerm), true));
    if (mimeTypePrefix) {
      clauses.push(
        anyOf([
          matchesName("/$"),
          {kind: "regex", field: "content.type", pattern: `^${escapeRegex(mimeTypePrefix)}`}
        ])
      );
    }
    return clauses;
  }, [buildDirectoryClause, directory, searchTerm, mimeTypePrefix]);

  const storageOptions = useMemo<StorageOptions>(
    () => ({
      filter: compileStorageClause(engine, allOf([...baseClauses, ...activeClauses])) ?? {},
      sort: SORT_MAP[sortBy],
      limit: ITEMS_PER_PAGE,
      skip,
      paginate: true
    }),
    [engine, baseClauses, activeClauses, sortBy, skip]
  );

  const folderOptions = useMemo<StorageOptions>(
    () => ({
      filter: compileStorageClause(engine, allOf([buildDirectoryClause(directory), matchesName("/$")])) ?? {},
      limit: 1,
      paginate: true
    }),
    [engine, buildDirectoryClause, directory]
  );

  const {
    currentData: storageResponse,
    isFetching: isStorageFetching,
    isError: isStorageError
  } = useGetStorageItemsQuery(storageOptions, {skip: !isOpen});

  const {data: folderResponse} = useGetStorageItemsQuery(folderOptions, {
    skip: !isOpen,
    refetchOnMountOrArgChange: 10
  });

  const isNarrowed = Boolean(mimeTypePrefix || searchTerm || activeFilter);
  const folderCount = isNarrowed ? 0 : folderResponse?.meta?.total ?? 0;
  const fileCount = Math.max(0, knownTotal - folderCount);

  useEffect(() => {
    if (!storageResponse || !isOpen) return;
    const page = storageResponse.data.map(convertStorageToTypeFile);
    setData(prev => {
      const merged = mergePage(prev, page, skip, fileKey);
      setHasNextPage(hasMorePages(merged.length, storageResponse.meta.total, page.length));
      return merged;
    });
    setKnownTotal(storageResponse.meta.total);
  }, [storageResponse, isOpen, skip, convertStorageToTypeFile]);

  const resetList = useCallback(() => {
    setData([]);
    setSkip(0);
    setHasNextPage(true);
  }, []);

  const loadMoreData = useCallback(() => {
    if (!hasNextPage || isStorageFetching || !storageResponse) return;
    setSkip(data.length);
  }, [hasNextPage, isStorageFetching, storageResponse, data.length]);

  const handleScroll = useCallback(
    (e: Event) => {
      const target = e.target as HTMLElement;
      if (!target) return;
      const {scrollTop, scrollHeight, clientHeight} = target;
      if (scrollTop + clientHeight >= scrollHeight - 100) loadMoreData();
    },
    [loadMoreData]
  );

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    container.addEventListener("scroll", handleScroll);
    return () => container.removeEventListener("scroll", handleScroll);
  }, [handleScroll, isOpen]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || !isOpen || isStorageFetching || !hasNextPage || data.length === 0) return;
    if (container.scrollHeight <= container.clientHeight + 100) loadMoreData();
  }, [data.length, hasNextPage, isOpen, isStorageFetching, loadMoreData]);

  const handleClose = useCallback(() => {
    setDirectory(["/"]);
    setSearchTerm("");
    setActiveFilter(null);
    setUploadError(null);
    resetList();
    onClose?.();
  }, [onClose, resetList]);

  useDialogKeyboard(dialogRef, isOpen, handleClose);

  const handleClickSortProp = (prop: TypeSortProp) => {
    if (sortBy !== prop) {
      setSortBy(prop);
      resetList();
    }
  };

  const selectFile = (file: TypeFile) => {
    const storageFile: Storage = {
      ...pickId(file),
      name: file.name,
      url: file.url,
      content: file.content
    };
    onFileSelect?.(storageFile);
    handleClose();
  };

  const handleClickFile = (file: TypeFile) => {
    if (file.name.endsWith("/")) {
      setDirectory(prev => [...prev, file.name.slice(directoryPath.length)]);
      resetList();
    } else {
      selectFile(file);
    }
  };

  const handleChangeSearch = (search: string) => {
    setSearchTerm(search);
    resetList();
  };

  const handleApplyFilter = (filter: TypeFilterValue) => {
    setActiveFilter(filter);
    resetList();
  };

  const handleClearFilter = () => {
    setActiveFilter(null);
    resetList();
  };

  const handleChangeDirectory = (index: number) => {
    setDirectory(directory.slice(0, index + 1));
    resetList();
  };

  const handleUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files;
    if (!files || files.length === 0) return;
    setUploadError(null);
    const transfer = new DataTransfer();
    Array.from(files).forEach(file =>
      transfer.items.add(new File([file], encodeURIComponent(directoryPath + file.name), {type: file.type}))
    );
    event.target.value = "";
    try {
      const uploaded = await uploadFiles({files: transfer.files}).unwrap();
      const first = uploaded?.[0];
      if (first) {
        selectFile(convertStorageToTypeFile(first));
      } else {
        resetList();
      }
    } catch (error) {
      const message = (error as {data?: {message?: string} | string})?.data;
      setUploadError(typeof message === "string" ? message : message?.message ?? "Upload failed");
    }
  };

  const visibleData = useMemo(() => {
    if (sortBy !== SORTS.NAME_ASC && sortBy !== SORTS.NAME_DESC) return data;
    const direction = sortBy === SORTS.NAME_ASC ? 1 : -1;
    return [...data].sort((a, b) => {
      const aFolder = a.name.endsWith("/");
      const bFolder = b.name.endsWith("/");
      if (aFolder !== bFolder) return aFolder ? -1 : 1;
      return direction * naturalCompare(a.name, b.name);
    });
  }, [data, sortBy]);

  const showSkeleton = isStorageFetching && (data.length === 0 || skip > 0);

  return (
    <Modal isOpen={isOpen} showCloseButton onClose={handleClose} className={styles.container} dimensionX="fill">
      <Modal.Header
        dimensionY="hug"
        root={{
          dimensionX: "fill",
          children: (
            <StorageModalHeading
              title={mimeTypePrefix?.startsWith("image") ? "Select an image" : "Select a file"}
              fileLength={fileCount}
              folderLength={folderCount}
              loadedLength={data.length}
              totalLength={knownTotal}
              onClickSort={handleClickSortProp}
              directory={directory}
              onChangeDirectory={handleChangeDirectory}
              onChangeSearch={handleChangeSearch}
              onApplyFilter={handleApplyFilter}
              onClearFilter={handleClearFilter}
              hasActiveFilter={!!activeFilter}
              onUpload={() => uploadInputRef.current?.click()}
              isUploading={isUploading}
            />
          )
        }}
        className={styles.header}
      />
      <input
        ref={uploadInputRef}
        type="file"
        hidden
        accept={mimeTypePrefix ? `${mimeTypePrefix}*` : undefined}
        onChange={handleUpload}
      />
      <Modal.Body className={styles.content} ref={containerRef}>
        {uploadError && (
          <div className={styles.errorState} role="alert">
            {uploadError}
          </div>
        )}
        {visibleData.map(el => (
          <div
            key={fileKey(el)}
            role="button"
            tabIndex={0}
            aria-label={el.name.endsWith("/") ? `Open folder ${el.name}` : `Select ${el.name}`}
            title={el.name}
            className={styles.fileButton}
            onClick={() => handleClickFile(el)}
            onKeyDown={event => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                handleClickFile(el);
              }
            }}
          >
            <AuthorizedStorageFileCard
              file={{...el, name: middleTruncate(el.name.slice(directoryPath.length) || el.name, 30)}}
              onClick={() => undefined}
              className={styles.file}
            />
          </div>
        ))}
        {showSkeleton &&
          [...Array(5)].map((_, index) => <StorageFileCardSkeleton key={`skeleton-${index}`} className={styles.file} />)}
        {isStorageError && !isStorageFetching && (
          <div className={styles.errorState} role="alert">
            Could not load files.
          </div>
        )}
        {!hasNextPage && data.length > 0 && !isStorageFetching && (
          <div className={styles.endIndicator}>
            All {data.length} {data.length === 1 ? "item" : "items"} loaded
          </div>
        )}
        {data.length === 0 && !isStorageFetching && !isStorageError && (
          <div className={styles.emptyState}>
            {searchTerm || activeFilter ? "No files match your search" : "This folder is empty"}
          </div>
        )}
      </Modal.Body>
    </Modal>
  );
};

export default memo(StorageFileSelect);
