
import {useCallback, useEffect, useMemo, useRef, useState, type ChangeEventHandler} from "react";
import {FlexElement, FluidContainer, Icon, Button, Popover} from "@spica/ui-kit";
import type {TypeFilterValue} from "../../../../utils/storageFilter";
import SearchBar from "../../../../components/atoms/search-bar/SearchBar";
import styles from "./StorageActionBar.module.scss";

import CreateFolder from "../create-folder-modal/CreateFolderModal";
import {ROOT_PATH} from "../../constants";
import CreateFile from "../create-file-modal/CreateFile";
import {useAppDispatch, useAppSelector} from "../../../../store/hook";
import {
  selectDirectory,
  selectCurrentDirectory,
  selectSearchQuery,
  setSearchQuery,
  setSearchResults,
  setFilterQuery
} from "../../../../store";
import StorageFilter from "../../../../components/molecules/storage-filter/StorageFilter";
import {STORAGE_TAG, storageApi, useLazyGetStorageItemsQuery} from "../../../../store/api/storageApi";
import useStorageService from "../../../../hooks/useStorage";
import {useEngine} from "../../../../hooks/useEngine";
import {compileStorageClause, escapeRegex, matchesName} from "../../../../utils/storageQuery";
import type {DirectoryItem} from "../../../../types/storage";
import type {Storage} from "../../../../store/api/storageApi";
import {
  buildStorageFilterQuery,
  cloneStorageFilterValues,
  createStorageFilterDefaultValues,
  isDefaultStorageFilter
} from "../../../../utils/storageFilter";

interface StorageActionBarProps {
  readonly onResetPreview?: () => void;
}

const SEARCH_DEBOUNCE_MS = 300;

export default function StorageActionBar({onResetPreview}: StorageActionBarProps) {
  const dispatch = useAppDispatch();
  const engine = useEngine();
  const directory = useAppSelector(selectDirectory);
  const currentDirectory = useAppSelector(selectCurrentDirectory);
  const searchQuery = useAppSelector(selectSearchQuery);
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const [appliedFilter, setAppliedFilter] = useState<TypeFilterValue>(createStorageFilterDefaultValues());
  const [triggerSearch, {isFetching: isSearchFetching}] = useLazyGetStorageItemsQuery();
  const {convertStorageToTypeFile} = useStorageService();
  const latestSearchRef = useRef("");
  const debounceTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const trimmedSearch = searchQuery.trim();
  const hasSearchInput = trimmedSearch.length > 0;

  const handleRefresh = useCallback(() => {
    onResetPreview?.();
    dispatch(storageApi.util.invalidateTags([STORAGE_TAG]));
  }, [dispatch, onResetPreview]);

  const handleSearchChange = useCallback<ChangeEventHandler<HTMLInputElement>>(
    event => {
      onResetPreview?.();
      dispatch(setSearchQuery(event.target.value));
    },
    [dispatch, onResetPreview]
  );

  const hasActiveFilter = useMemo(() => !isDefaultStorageFilter(appliedFilter), [appliedFilter]);

  const filterInitialValues = useMemo(() => cloneStorageFilterValues(appliedFilter), [appliedFilter]);

  const handleToggleFilter = () => {
    setIsFilterOpen(prev => !prev);
  };

  const handleApplyFilter = (values: TypeFilterValue) => {
    onResetPreview?.();
    const clonedFilter = cloneStorageFilterValues(values);
    setAppliedFilter(clonedFilter);
    setIsFilterOpen(false);

    const filterQuery = buildStorageFilterQuery(clonedFilter, engine);
    dispatch(setFilterQuery(filterQuery));
  };

  const handleCancelFilter = () => {
    setIsFilterOpen(false);
  };

  const handleClearFilters = () => {
    onResetPreview?.();
    setAppliedFilter(createStorageFilterDefaultValues());
    setIsFilterOpen(false);
    dispatch(setFilterQuery(null));
  };

  const convertSearchResults = useCallback(
    (items: Storage[], query: string): DirectoryItem[] => {
      const normalizedQuery = query.toLowerCase();

      return items
        .map(item => {
          const typeFile = convertStorageToTypeFile(item);
          const isDirectory = typeFile.content?.type === "inode/directory";
          const pathSegments = (item.name || "").split("/").filter(Boolean);
          const baseName = pathSegments.at(-1) || item.name || "";
          const label = isDirectory ? `${baseName}/` : baseName;

          return {
            ...typeFile,
            label,
            fullPath: item.name,
            currentDepth: 1,
            isActive: false,
            items: undefined
          };
        })
        .filter(item => {
          const baseLabel = (item.label || item.name || "").replace(/\/$/, "").toLowerCase();
          return baseLabel.includes(normalizedQuery);
        });
    },
    [convertStorageToTypeFile]
  );


  useEffect(() => {
    const trimmedQuery = searchQuery.trim();
    latestSearchRef.current = trimmedQuery;

    if (debounceTimeoutRef.current) {
      clearTimeout(debounceTimeoutRef.current);
    }

    if (!trimmedQuery) {
      dispatch(setSearchResults([]));
      return;
    }

    let isCancelled = false;

    const timeoutId = setTimeout(async () => {
      try {
        const response = await triggerSearch({
          filter: compileStorageClause(engine, matchesName(escapeRegex(trimmedQuery), true))!,
          limit: 50,
          paginate: true
        }).unwrap();

        if (isCancelled || latestSearchRef.current !== trimmedQuery) {
          return;
        }

        const filteredResults = convertSearchResults(response.data, trimmedQuery);
        dispatch(setSearchResults(filteredResults));
      } catch (error) {
        if (!isCancelled && latestSearchRef.current === trimmedQuery) {
          dispatch(setSearchResults([]));
          console.error("Storage search failed:", error);
        }
      }
    }, SEARCH_DEBOUNCE_MS);

    debounceTimeoutRef.current = timeoutId;

    return () => {
      isCancelled = true;
      clearTimeout(timeoutId);
    };
  }, [searchQuery, triggerSearch, dispatch, convertSearchResults, engine]);
  
  const visibleDirectories = directory
    .filter(dir => dir.currentDepth)
    .sort((a, b) => (a.currentDepth || 0) - (b.currentDepth || 0));
  
  const currentItemNames = visibleDirectories
    .flatMap(dir => dir.items?.map(item => item.name).filter(Boolean) || []);

  const prefix =
    !currentDirectory || currentDirectory === ROOT_PATH
      ? ""
      : currentDirectory.split("/").filter(Boolean).join("/") + "/";

  return (
    <FluidContainer
      className={styles.actionBar}
      prefix={{
        className: styles.actionSection,
        children: <FlexElement className={styles.actionGroup}>
          <SearchBar
            loading={hasSearchInput && isSearchFetching}
            inputProps={{
              value: searchQuery,
              onChange: handleSearchChange
            }}
          />
          <FlexElement alignment="center" gap={10}>
            <Popover
              open={isFilterOpen}
              onClose={() => setIsFilterOpen(false)}
              placement="bottom"
              content={
                <StorageFilter
                  initialValues={filterInitialValues}
                  onApply={handleApplyFilter}
                  onCancel={handleCancelFilter}
                />
              }
            >
              <Button  onClick={handleToggleFilter} color={hasActiveFilter ? "primary" : undefined}>
                <Icon name="filter" size="sm" />
                Filter
                {hasActiveFilter && <Icon name="check" size="sm" />}
              </Button>
            </Popover>
            {hasActiveFilter && (
              <Button variant="text" onClick={handleClearFilters}>
                <Icon name="close" size="sm" />
                Clear Filters
              </Button>
            )}
          </FlexElement>
        </FlexElement>
      }}
      suffix={{
        className: styles.actionSection,
        children: (
          <FlexElement className={styles.actionGroup}>
            <Button className={styles.actionBarButton} variant="filled" onClick={handleRefresh}>
              <Icon name="refresh" />
              Refresh
            </Button>
            <CreateFile prefix={prefix} className={styles.actionBarButton}/>
            <CreateFolder prefix={prefix} forbiddenNames={currentItemNames} buttonClassName={styles.actionBarButton}/>
          </FlexElement>
        )
      }}
    />
  );
}
