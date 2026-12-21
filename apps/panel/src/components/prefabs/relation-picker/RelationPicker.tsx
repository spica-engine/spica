/**
 * @owner Kanan Gasimov
 * email: rio.kenan@gmail.com
 */

import React, {useCallback, useState, useEffect, useMemo} from "react";
import {useFillScrollContainer} from "../../../hooks/useFillScrollContainer";
import {useEngine} from "../../../hooks/useEngine";
import {useKeyField} from "../../../hooks/useKeyField";
import FilterPanel from "../filter-panel/FilterPanel";
import type {FilterConditionRow, FilterField} from "../filter-panel/types";
import {conditionsToExpression} from "../filter-panel/filterPanelUtils";
import type {Property} from "src/store/api/bucketApi";
import {Button, FlexElement, FluidContainer, InfiniteList, Text} from "@spica/ui-kit";
import styles from "./RelationPicker.module.scss";
import {useGetBucketDataQuery, useGetBucketQuery, useLazyGetBucketDataQuery} from "../../../store/api/bucketApi";
import { extractPrimaryColumns, extractPrimaryFieldValue } from "./primaryFieldUtils";
import { useBucketLookup } from "../../../contexts/BucketLookupContext";
import { keyOf, DEFAULT_KEY_FIELD } from "../../../utils/recordKey";
import { relationLabelField } from "../../../domain/relationTarget";
import { filterFieldTypeOf } from "../../../domain/filterFieldType";

type RelationPickerProps = {
  bucketId?: string | null;
  onSelect?: (value: any) => void;
  onCancel?: () => void;
  currentValue?: any;
  selectedIds?: string[];
  hideCancel?: boolean;
  bucketProperties?: Record<string, Property>;
};

const RelationPicker: React.FC<RelationPickerProps> = ({
  bucketId,
  onSelect,
  onCancel,
  currentValue,
  selectedIds,
  hideCancel,
  bucketProperties: providedBucketProperties
}) => {
  const [appliedFilter, setAppliedFilter] = useState<Record<string, any> | string | null>(null);
  const [additionalPages, setAdditionalPages] = useState<any[]>([]);
  const [currentPage, setCurrentPage] = useState(0);
  const [isFetchingMore, setIsFetchingMore] = useState(false);
  const LIMIT = 15;
  const hasBucketId = typeof bucketId === "string" && bucketId.trim().length > 0;
  const resolvedBucketId = hasBucketId ? bucketId : undefined;
  const keyField = useKeyField(resolvedBucketId);
  const engine = useEngine();
  
  const {data: bucket} = useGetBucketQuery(resolvedBucketId as string, {
    skip: !resolvedBucketId,
  });
  const bucketLookup = useBucketLookup();
  const labelField = relationLabelField(engine, bucket);
  const relatedKeyField = keyField ?? DEFAULT_KEY_FIELD;
  
  const { data: initialData, isLoading: isInitialLoading, isFetching } = useGetBucketDataQuery({
    bucketId: resolvedBucketId as string,
    paginate: true,
    relation: true,
    limit: LIMIT,
    skip: 0,
    sort: { [keyField ?? DEFAULT_KEY_FIELD]: -1 },
    filter: appliedFilter || undefined
  }, {
    skip: !resolvedBucketId || keyField === undefined,
  });

  const [getBucketData] = useLazyGetBucketDataQuery();

  const items = useMemo(() => {
    const initial = initialData?.data || [];
    return [...initial, ...additionalPages];
  }, [initialData, additionalPages]);

  const [lastPageSize, setLastPageSize] = useState<number>(LIMIT);

  const hasMore = useMemo(() => {
    if (!initialData) return false;
    
    if (lastPageSize < LIMIT) return false;
    
    if (initialData.meta?.total !== undefined) {
      return items.length < initialData.meta.total;
    }
    
    return lastPageSize === LIMIT;
  }, [initialData, items.length, lastPageSize, LIMIT]);

  useEffect(() => {
    setAdditionalPages([]);
    setCurrentPage(0);
    setLastPageSize(LIMIT);
  }, [appliedFilter, bucketId, LIMIT]);

  useEffect(() => {
    if (initialData?.data) {
      setLastPageSize(initialData.data.length);
    }
  }, [initialData]);

  const fetchMoreData = useCallback(async () => {
    if (!resolvedBucketId || isFetching) return;
    
    const nextPage = currentPage + 1;
    const skipValue = nextPage * LIMIT;

    setIsFetchingMore(true);
    try {
      const result = await getBucketData({
        bucketId: resolvedBucketId,
        paginate: true,
        relation: true,
        limit: LIMIT,
        skip: skipValue,
        sort: { [keyField ?? DEFAULT_KEY_FIELD]: -1 },
        filter: appliedFilter || undefined
      }).unwrap();

      if (result?.data) {
        const fetchedCount = result.data.length;
        
        setLastPageSize(fetchedCount);
        
        if (fetchedCount > 0) {
          setAdditionalPages(prev => [...prev, ...result.data]);
          setCurrentPage(nextPage);
        }
      }
    } catch (error) {
      console.error('Error fetching more data:', error);
    } finally {
      setIsFetchingMore(false);
    }
  }, [resolvedBucketId, appliedFilter, currentPage, LIMIT, getBucketData, isFetching, keyField]);

  useFillScrollContainer({
    containerId: "scrollableDiv",
    hasMore,
    isFetching: isFetching || isFetchingMore,
    itemCount: items.length,
    onLoadMore: fetchMoreData,
  });

  const filterFields = useMemo((): FilterField[] => {
    const props = bucket?.properties || {};
    const skipTypes = new Set(["relation", "location", "object", "array", "json", "storage"]);
    return Object.entries(props)
      .filter(([, prop]: [string, any]) => !skipTypes.has(prop.type))
      .map(([key, prop]: [string, any]): FilterField => {
        const type = filterFieldTypeOf(prop);
        const field: FilterField = {key, label: prop.title || key, type};
        if (type === "enum" && prop.items?.enum) {
          field.enumOptions = (prop.items.enum as string[]).map((v: string) => ({label: v, value: v}));
        }
        return field;
      });
  }, [bucket]);

  const handleFilterApply = useCallback(
    (filter: Record<string, any> | null, conditions: FilterConditionRow[]) => {
      setAppliedFilter(engine === "postgresql" ? conditionsToExpression(conditions, filterFields) : filter);
      setAdditionalPages([]);
      setCurrentPage(0);
    },
    [engine, filterFields]
  );

  const handleFilterClear = useCallback(() => {
    setAppliedFilter(null);
    setAdditionalPages([]);
    setCurrentPage(0);
  }, []);

  return (
    <FlexElement direction="vertical" gap={10} className={styles.picker}>
      {!resolvedBucketId && (
        <FlexElement dimensionX="fill" dimensionY={100} alignment="center" className={styles.empty}>
          <Text size="medium">Relation bucket is not configured.</Text>
        </FlexElement>
      )}

      {resolvedBucketId && filterFields.length > 0 && (
        <FilterPanel
          fields={filterFields}
          onApply={handleFilterApply}
          onClear={handleFilterClear}
          className={styles.filter}
        />
      )}
      
      {resolvedBucketId && items.length === 0 && !isInitialLoading && !isFetching && (
        <FlexElement dimensionX="fill" dimensionY={100} alignment="center" className={styles.empty}>
          <Text size="medium">No data found</Text>
        </FlexElement>
      )}

      {resolvedBucketId && isInitialLoading && items.length === 0 && (
        <FlexElement dimensionX="fill" dimensionY={100} alignment="center">
          <Text size="medium">Loading...</Text>
        </FlexElement>
      )}
      
      {resolvedBucketId && items.length > 0 && (
        <div className={styles.list}>
        <div className={styles.optionHeader}>
          <span>ID</span>
          <span>Primary</span>
        </div>
        <div id="scrollableDiv" className={styles.scrollableContainer}>
          <InfiniteList
            dataLength={items.length}
            next={fetchMoreData}
            hasMore={hasMore}
            loader={
              <FlexElement dimensionX="fill" alignment="center" className={styles.loader}>
                <Text size="small">Loading...</Text>
              </FlexElement>
            }
            scrollableTarget="scrollableDiv"
          >
            <FlexElement
              dimensionX="fill"
              direction="vertical"
              alignment="leftCenter"
              gap={0}
            >
              {items.map((item: any) => {
                const properties = bucket?.properties || {};
                const itemKey = keyOf(item, relatedKeyField);
                const primaryFieldValue = extractPrimaryFieldValue(item, properties, labelField, relatedKeyField);
                const primaryColumns = extractPrimaryColumns(item, properties, labelField);
                // The primary column shows the resolved primary value(s); when a
                // related bucket has no primary the column stays blank while the id
                // column keeps every row aligned.
                const hasPrimary = primaryColumns.length > 0;
                const primaryText = hasPrimary
                  ? primaryColumns.map(column => column.value).join(" · ")
                  : "";

                const handleItemSelect = () => {
                      bucketLookup.setRelationLabel(resolvedBucketId, itemKey, primaryFieldValue);

                  onSelect?.({
                    id: itemKey,
                    label: primaryFieldValue,
                    columns: primaryColumns
                  });
                };

                const isSelected = selectedIds ? selectedIds.includes(itemKey) : false;

                return (
                  <FluidContainer
                    key={itemKey}
                    className={`${styles.item} ${isSelected ? styles.itemSelected : ""}`}
                    aria-selected={isSelected}
                    mode="fill"
                    dimensionX="fill"
                    gap={10}
                    root={{
                      children: (
                        <span className={styles.optionRow}>
                          <span className={styles.optionId} title={itemKey}>
                            {isSelected && <span className={styles.optionCheck} aria-hidden="true">✓</span>}
                            {itemKey}
                          </span>
                          <span
                            className={styles.optionPrimary}
                            title={primaryText || undefined}
                          >
                            {primaryText}
                          </span>
                        </span>
                      )
                    }}
                    onClick={handleItemSelect}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e: React.KeyboardEvent) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        handleItemSelect();
                      }
                    }}
                  />
                );
              })}
            </FlexElement>
          </InfiniteList>
        </div>
        </div>
      )}

      {!hideCancel && (
        <FlexElement dimensionX="fill" direction="horizontal" gap={10} alignment="rightCenter">
          <Button variant="filled" onClick={onCancel}>
            Cancel
          </Button>
        </FlexElement>
      )}
    </FlexElement>
  );
};

export default RelationPicker;
