import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {FlexElement, Icon, Table, type TableColumn, Button, Popover, type IconName } from "@spica/ui-kit";
import {useEntrySelection} from "../../../hooks/useEntrySelection";
import type { BucketSchema, BucketDataRow, BucketProperty } from "./types";
import { cellRegistry } from "./cellRegistry";
import styles from "./BucketTable.module.scss";
import cellStyles from "./cells/Cells.module.scss";
import type {FieldFormState} from "../../../domain/fields/types";
import type {BucketType} from "../../../store/api/bucketApi";
import { FieldKind } from "../../../domain/fields/types";
import { useCreateBucketFieldMutation, useDeleteBucketFieldMutation } from "../../../store/api/bucketApi";
import BucketFieldPopup from "../../molecules/bucket-field-popup/BucketFieldPopup";
import AddFieldModal from "../add-field-modal/AddFieldModal";
import { FIELD_REGISTRY } from "../../../domain/fields/registry";
import { propertyToFieldFormState } from "../../../domain/fields/propertyToFormState";
import ColumnActionsMenu from "../../molecules/column-actions-menu/ColumnActionsMenu";
import Confirmation from "../../molecules/confirmation/Confirmation";
import useLocalStorage from "../../../hooks/useLocalStorage";
import type { TableRowClickParams } from "@spica/ui-kit";
import { CellSelectionProvider } from "./useCellSelection";
import { idOf, keyOf, DEFAULT_KEY_FIELD } from "../../../utils/recordKey";
import { useKeyField } from "../../../hooks/useKeyField";
import { usePrincipalKey } from "../../../hooks/usePrincipalKey";
import { DEFAULT_ROW_HEIGHT, visibleRowRange } from "./virtualRows";

interface BucketTableNewProps {
  bucket: BucketSchema;
  data: BucketDataRow[];
  onDataChange?: (rowId: string, propertyKey: string, newValue: any) => void;
  onRowClick?: (params: TableRowClickParams<BucketDataRow>) => void;
  onExpandRow?: (row: BucketDataRow) => void;
  onNewEntry?: () => void;
  loading?: boolean;
  totalCount?: number;
  visibleColumns?: Record<string, boolean>;
  onSort?: (sort: Record<string, 1 | -1> | null) => void;
  appliedSort?: Record<string, 1 | -1> | null;
  searchText?: string;
  filterActive?: boolean;
  onClearSearchAndFilter?: () => void;
  onSelectAllMatching?: () => Promise<void>;
  onHideColumn?: (key: string) => void;
  onLoadMore?: () => void;
  hasMore?: boolean;
  isLoadingMore?: boolean;
}


type BucketIndex = {definition: Record<string, number | string>; options?: Record<string, any>};

/**
 * Recompute the bucket-level `indexes` array for a single field after a field
 * create/edit. The backend (BucketService.updateIndexes) turns each entry into a
 * real MongoDB index, so the "Unique Values" / "Indexed field in database"
 * toggles must be expressed here — they have no valid home on the property
 * itself (the bucket schema only allows `translate`/`history` in property
 * `options`).
 *
 * We only manage the single-field index the UI toggles control; any other
 * (e.g. compound) indexes are left untouched. The previous single-field index
 * for the field is dropped first, which also covers renames and disabling.
 * A unique index implies "indexed", so `unique` alone is enough to create one.
 */
function applyFieldIndex(
  indexes: BucketIndex[] | undefined,
  fieldName: string,
  opts: {index?: boolean; unique?: boolean},
  oldFieldName: string = fieldName
): BucketIndex[] {
  const isSingleFieldIndexOn = (idx: BucketIndex, field: string) => {
    const keys = Object.keys(idx?.definition ?? {});
    return keys.length === 1 && keys[0] === field;
  };

  const next = (indexes ?? []).filter(
    idx => !isSingleFieldIndexOn(idx, oldFieldName) && !isSingleFieldIndexOn(idx, fieldName)
  );

  const wantsUnique = !!opts.unique;
  const wantsIndex = wantsUnique || !!opts.index;

  if (wantsIndex) {
    next.push({
      definition: {[fieldName]: 1},
      ...(wantsUnique ? {options: {unique: true}} : {})
    });
  }

  return next;
}

function moveElement<T>(arr: T[], direction: "left" | "right", target: T): T[] {
  const index = arr.indexOf(target);
  if (index === -1) return arr;

  if (direction === "left" && index > 0) {
    const newArr = [...arr];
    [newArr[index - 1], newArr[index]] = [newArr[index], newArr[index - 1]];
    return newArr;
  }

  if (direction === "right" && index < arr.length - 1) {
    const newArr = [...arr];
    [newArr[index], newArr[index + 1]] = [newArr[index + 1], newArr[index]];
    return newArr;
  }

  return arr;
}

interface ColumnHeaderProps {
  title?: string;
  icon?: IconName;
  showDropdownIcon?: boolean;
  fieldKey?: string;
  onEdit?: () => void;
  onMoveRight?: (fieldKey: string) => void;
  onMoveLeft?: (fieldKey: string) => void;
  onSortAsc?: (fieldKey: string) => void;
  onSortDesc?: (fieldKey: string) => void;
  onHide?: (fieldKey: string) => void;
  sortDirection?: 1 | -1;
  onDelete?: () => Promise<void | string>;
}

const ColumnHeader = ({
  title,
  icon,
  showDropdownIcon,
  fieldKey,
  onEdit,
  onMoveRight,
  onMoveLeft,
  onSortAsc,
  onSortDesc,
  onHide,
  sortDirection,
  onDelete
}: ColumnHeaderProps) => {
  const [fieldDeletionError, setFieldDeletionError] = useState<string | undefined>(undefined);
  const [isFieldDeletionLoading, setIsFieldDeletionLoading] = useState(false);
  const [isOpen, setIsOpen] = useState(false);

  const handleClose = () => {
    setIsOpen(false);
    setFieldDeletionError(undefined);
  };
  const handleOpen = () => setIsOpen(true);

  const [isConfirmationOpen, setIsConfirmationOpen] = useState(false);
  const openConfirmation = useCallback(() => setIsConfirmationOpen(true), []);
  const closeConfirmation = useCallback(() => {
    setIsConfirmationOpen(false);
    setFieldDeletionError(undefined);
    handleClose();
  }, []);

  const confirmDelete = useCallback(() => {
    setFieldDeletionError(undefined);
    setIsFieldDeletionLoading(true);
    onDelete?.().then(result => {
      setIsFieldDeletionLoading(false);
      if (typeof result === "string") {
        setFieldDeletionError(result);
        return;
      }
      closeConfirmation();
    });
  }, [onDelete]);

  const handleMoveRight = useCallback(() => {
    if (fieldKey) onMoveRight?.(fieldKey);
    handleClose();
  }, [onMoveRight, fieldKey]);

  const handleMoveLeft = useCallback(() => {
    if (fieldKey) onMoveLeft?.(fieldKey);
    handleClose();
  }, [onMoveLeft, fieldKey]);

  const handleSortAsc = useCallback(() => {
    if (fieldKey) onSortAsc?.(fieldKey);
    handleClose();
  }, [onSortAsc, fieldKey]);

  const handleSortDesc = useCallback(() => {
    if (fieldKey) onSortDesc?.(fieldKey);
    handleClose();
  }, [onSortDesc, fieldKey]);

  const handleEdit = useCallback(() => {
    onEdit?.();
    handleClose();
  }, [onEdit]);

  const handleHide = useCallback(() => {
    if (fieldKey) onHide?.(fieldKey);
    handleClose();
  }, [onHide, fieldKey]);

  return (
    <>
      <div className={styles.columnHeaderWrapper}>
        <div className={styles.columnHeaderText}>
          {icon && <Icon name={icon} size={16} className={styles.headerIcon} />}
          <span title={title}>{title || "\u00A0"}</span>
          {sortDirection && (
            <span
              className={styles.sortIndicator}
              title={sortDirection === 1 ? "Sorted ascending" : "Sorted descending"}
              aria-label={sortDirection === 1 ? "Sorted ascending" : "Sorted descending"}
            >
              <Icon name={sortDirection === 1 ? "arrowUp" : "arrowDown"} size={12} />
            </span>
          )}
        </div>
        {showDropdownIcon && (
          <Popover
            open={isOpen}
            onClose={handleClose}
            content={
              <ColumnActionsMenu
                onEdit={onEdit ? handleEdit : undefined}
                onMoveRight={onMoveRight ? handleMoveRight : undefined}
                onMoveLeft={onMoveLeft ? handleMoveLeft : undefined}
                onSortAsc={handleSortAsc}
                onSortDesc={handleSortDesc}
                onHide={onHide ? handleHide : undefined}
                onDelete={onDelete ? openConfirmation : undefined}
              />
            }
            contentProps={{
              className: styles.popover
            }}
            placement="bottom"
          >
            <Button aria-label={`Column options for ${title}`} variant="icon" onClick={handleOpen} className={styles.dropdownIcon}>
              <Icon name="chevronDown" size={16} />
            </Button>
          </Popover>
        )}
      </div>
      {isConfirmationOpen && (
        <Confirmation
          title="DELETE FIELD"
          description={
            <>
              <span>
                Are you sure you want to delete the field <strong>"{fieldKey}"</strong>? This removes
                it from every entry in the bucket.
              </span>
              <span>
                Please type <strong>{fieldKey}</strong> to confirm deletion.
              </span>
            </>
          }
          inputPlaceholder="Type Here"
          confirmLabel={
            <>
              <Icon name="delete" />
              Delete
            </>
          }
          cancelLabel={
            <>
              <Icon name="close" />
              Cancel
            </>
          }
          showInput
          confirmCondition={val => !!fieldKey && val === fieldKey}
          onConfirm={confirmDelete}
          onCancel={closeConfirmation}
          error={fieldDeletionError}
          loading={isFieldDeletionLoading}
        />
      )}
    </>
  );
};


// Only fire once the scroller is actually at the end. The tolerance absorbs the
// fractional scrollTop browsers report under page zoom / HiDPI, which otherwise
// never settles at exactly zero.
const REACH_BOTTOM_TOLERANCE = 2;

const SPACER_MARKER = "__virtualSpacer";

type SpacerRow = {[SPACER_MARKER]: "top" | "bottom"; height: number};

const isSpacerRow = (row: BucketDataRow): row is SpacerRow => !!row?.[SPACER_MARKER];

const renderSpacer = (row: SpacerRow) => (
  <div key={row[SPACER_MARKER]} className={styles.virtualSpacer} style={{height: row.height}} aria-hidden="true" />
);


const BucketTable: React.FC<BucketTableNewProps> = ({
  onNewEntry,
  bucket, 
  data,
  onDataChange,
  onRowClick,
  onExpandRow,
  loading = false,
  totalCount,
  visibleColumns,
  onSort,
  appliedSort,
  searchText,
  filterActive = false,
  onClearSearchAndFilter,
  onSelectAllMatching,
  onHideColumn,
  onLoadMore,
  hasMore = false,
  isLoadingMore = false
}) => {
  const principalKey = usePrincipalKey();
  const keyField = useKeyField(idOf(bucket)!) ?? DEFAULT_KEY_FIELD;
  const keyIsProperty = keyField in (bucket?.properties ?? {});
  const rowKey = useCallback((row: BucketDataRow) => keyOf(row, keyField), [keyField]);
  const {selectedEntries, selectEntry, deselectEntry, selectEntries, resetSelection} = useEntrySelection(idOf(bucket)!);

  const [createBucketField] = useCreateBucketFieldMutation();
  const [deleteBucketField] = useDeleteBucketFieldMutation();
  const tableContainerRef = useRef<HTMLDivElement>(null);

  // A scroll event and a ResizeObserver callback can both land before React has
  // committed `isLoadingMore`, so that flag alone lets the same page be requested
  // twice. The row count a request was issued at rejects the second caller
  // synchronously, and resets once the request settles so a failed page can still
  // be retried at the same offset.
  const requestedAtRef = useRef(-1);
  useEffect(() => {
    if (!isLoadingMore) requestedAtRef.current = -1;
  }, [isLoadingMore]);

  const handleReachBottom = useCallback(() => {
    if (!hasMore || isLoadingMore || requestedAtRef.current === data.length) return;
    requestedAtRef.current = data.length;
    onLoadMore?.();
  }, [hasMore, isLoadingMore, onLoadMore, data.length]);

  // The ui-kit Table exposes no bottom-detection API, so the panel owns it: the
  // Table's internal `.tableArea` is the `overflow: auto` scroll container.
  useEffect(() => {
    const area = tableContainerRef.current?.querySelector<HTMLElement>('[class*="tableArea"]');
    if (!area) {
      // Matching the ui-kit's internal class is the only handle it offers. If a
      // version bump renames it, pagination goes inert with no type or runtime
      // error — the exact failure this hook was written to fix — so say so.
      if (import.meta.env.DEV) {
        console.warn(
          "[BucketTable] ui-kit Table scroll container not found; infinite scroll is inert. " +
            "The ui-kit likely renamed its internal `tableArea` class."
        );
      }
      return;
    }

    const check = () => {
      // Also true when the rows don't overflow at all: nothing can be scrolled,
      // so the next page has to be pulled in without waiting for a scroll event.
      if (area.scrollHeight - area.scrollTop - area.clientHeight <= REACH_BOTTOM_TOLERANCE) {
        handleReachBottom();
      }
    };

    area.addEventListener("scroll", check, {passive: true});
    // Re-probe as rows arrive and as the viewport resizes, so a list that ends up
    // too short to scroll still advances. ResizeObserver also fires once on observe.
    const observer = new ResizeObserver(check);
    observer.observe(area);
    if (area.firstElementChild) observer.observe(area.firstElementChild);

    return () => {
      area.removeEventListener("scroll", check);
      observer.disconnect();
    };
  }, [handleReachBottom]);

  // Switching buckets must start at the top: the ui-kit Table keeps its internal
  // `.tableArea` scroll position across data swaps, so reset both the wrapper and
  // its scrollable descendant on both axes after the new bucket renders.
  useEffect(() => {
    const reset = () => {
      const wrapper = tableContainerRef.current;
      if (!wrapper) return;
      wrapper.scrollTop = 0;
      wrapper.scrollLeft = 0;
      const scrollable = wrapper.querySelector<HTMLElement>('[class*="tableArea"]');
      if (scrollable) {
        scrollable.scrollTop = 0;
        scrollable.scrollLeft = 0;
      }
    };
    reset();
    const id = requestAnimationFrame(reset);
    return () => cancelAnimationFrame(id);
  }, [idOf(bucket)!]);

  const [viewport, setViewport] = useState({scrollTop: 0, height: 0});
  const [rowHeight, setRowHeight] = useState(DEFAULT_ROW_HEIGHT);

  useEffect(() => {
    const area = tableContainerRef.current?.querySelector<HTMLElement>('[class*="tableArea"]');
    if (!area) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      const next = {scrollTop: area.scrollTop, height: area.clientHeight};
      setViewport(prev => (prev.scrollTop === next.scrollTop && prev.height === next.height ? prev : next));
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    area.addEventListener("scroll", schedule, {passive: true});
    const observer = new ResizeObserver(schedule);
    observer.observe(area);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      area.removeEventListener("scroll", schedule);
      observer.disconnect();
    };
  }, [idOf(bucket)]);

  const {start: windowStart, end: windowEnd} = visibleRowRange(
    data.length,
    viewport.scrollTop,
    viewport.height || window.innerHeight,
    rowHeight
  );

  const tableRows = useMemo((): BucketDataRow[] => {
    const rows: BucketDataRow[] = [];
    if (windowStart > 0) rows.push({[SPACER_MARKER]: "top", height: windowStart * rowHeight});
    for (let index = windowStart; index < windowEnd; index++) rows.push(data[index]);
    if (windowEnd < data.length) {
      rows.push({[SPACER_MARKER]: "bottom", height: (data.length - windowEnd) * rowHeight});
    }
    return rows;
  }, [data, windowStart, windowEnd, rowHeight]);

  useLayoutEffect(() => {
    const body = tableContainerRef.current?.querySelector("tbody");
    if (!body) return;
    let total = 0;
    let count = 0;
    body.querySelectorAll<HTMLTableRowElement>(":scope > tr").forEach(tr => {
      if (tr.querySelector(`.${styles.virtualSpacer}`)) return;
      total += tr.getBoundingClientRect().height;
      count++;
    });
    if (!count) return;
    const measured = total / count;
    if (measured > 0 && Math.abs(measured - rowHeight) > 0.5) setRowHeight(measured);
  }, [tableRows, rowHeight]);

  const revealRow = useCallback(
    (rowId: string) => {
      const area = tableContainerRef.current?.querySelector<HTMLElement>('[class*="tableArea"]');
      const index = data.findIndex(row => rowKey(row) === rowId);
      if (!area || index === -1) return;
      const top = index * rowHeight;
      const bottom = top + rowHeight;
      const header = area.querySelector("thead")?.getBoundingClientRect().height ?? 0;
      if (top < area.scrollTop) area.scrollTop = top;
      else if (bottom + header > area.scrollTop + area.clientHeight) area.scrollTop = bottom + header - area.clientHeight;
    },
    [data, rowKey, rowHeight]
  );

  const handleRowClick = useCallback(
    (params: TableRowClickParams<BucketDataRow>) => {
      if (isSpacerRow(params.row)) return;
      onRowClick?.({...params, rowIndex: params.rowIndex + windowStart - (windowStart > 0 ? 1 : 0)});
    },
    [onRowClick, windowStart]
  );

  const [selectingAll, setSelectingAll] = useState(false);
  const handleSelectAllMatching = useCallback(async () => {
    if (!onSelectAllMatching) return;
    setSelectingAll(true);
    try {
      await onSelectAllMatching();
    } finally {
      setSelectingAll(false);
    }
  }, [onSelectAllMatching]);

  const [editingField, setEditingField] = useState<{
    key: string;
    kind: FieldKind;
    formState: FieldFormState;
  } | null>(null);

  const [fieldsOrder, setFieldsOrder] = useLocalStorage<string[]>(
    `${idOf(bucket)}-fields-order`,
    bucket?.properties ? Object.keys(bucket.properties) : []
  );

  const forbiddenFieldNames = useMemo(() => {
    return bucket?.properties ? Object.keys(bucket.properties) : [];
  }, [bucket]);

  const editForbiddenFieldNames = useMemo(() => {
    if (!editingField) return forbiddenFieldNames;
    return forbiddenFieldNames.filter(n => n !== editingField.key);
  }, [forbiddenFieldNames, editingField]);

  const handleSaveAndClose = useCallback(
    async (values: FieldFormState, kind: FieldKind): Promise<BucketType> => {
      if (!bucket) {
        throw new Error("No bucket available");
      }

      const fieldProperty = FIELD_REGISTRY[kind]?.buildCreationFormApiProperty(values);
      const {requiredField, primaryField, uniqueValues, index} =
        values.configurationValues as Record<string, boolean | undefined>;
      const {title} = values.fieldValues;

      const bucketType = bucket as unknown as BucketType;

      const modifiedBucket: BucketType = {
        ...bucketType,
        properties: {
          ...bucket.properties,
          [title]: fieldProperty
        },
        required: requiredField ? [...(bucketType.required || []), title] : bucketType.required,
        primary: primaryField ? title : bucket.primary,
        indexes: applyFieldIndex((bucketType as any).indexes, title, {index, unique: uniqueValues})
      } as BucketType;

      const result = await createBucketField(modifiedBucket);
      if (!result.data) {
        throw new Error("Failed to create bucket field");
      }
      
      return result.data;
    },
    [bucket, createBucketField]
  );

  const handleOpenEditField = useCallback(
    (key: string, property: BucketProperty) => {
      const formState = propertyToFieldFormState(key, property, bucket as unknown as BucketSchema, principalKey);
      setEditingField({key, kind: formState.type, formState});
    },
    [bucket, principalKey]
  );

  const handleEditSaveAndClose = useCallback(
    async (values: FieldFormState, kind: FieldKind): Promise<BucketType> => {
      if (!bucket || !editingField) throw new Error("No bucket or editing field");

      const fieldProperty = FIELD_REGISTRY[kind]?.buildCreationFormApiProperty(values);
      const {requiredField, primaryField, uniqueValues, index} =
        values.configurationValues as Record<string, boolean | undefined>;
      const newTitle = values.fieldValues.title;
      const oldKey = editingField.key;

      const bucketType = bucket as unknown as BucketType;
      const {[oldKey]: _removed, ...otherProperties} = (bucketType.properties ?? {}) as Record<string, any>;

      const prevRequired = bucketType.required ?? [];
      const required = [
        ...prevRequired.filter((r: string) => r !== oldKey),
        ...(requiredField ? [newTitle] : [])
      ];

      let primary = bucketType.primary === oldKey ? undefined : bucketType.primary;
      if (primaryField) primary = newTitle;

      const indexes = applyFieldIndex(
        (bucketType as any).indexes,
        newTitle,
        {index, unique: uniqueValues},
        oldKey
      );

      const modifiedBucket: BucketType = {
        ...bucketType,
        properties: {...otherProperties, [newTitle]: fieldProperty},
        required: required.length ? required : undefined,
        primary,
        indexes
      } as BucketType;

      const result = await createBucketField(modifiedBucket);
      if (!result.data) throw new Error("Failed to update bucket field");
      setEditingField(null);
      return result.data;
    },
    [bucket, editingField, createBucketField]
  );

  const getPropertyIcon = useCallback((type: string) => {
    const typeToKindMap: Record<string, FieldKind> = {
      string: FieldKind.String,
      textarea: FieldKind.Textarea,
      number: FieldKind.Number,
      date: FieldKind.Date,
      relation: FieldKind.Relation,
      boolean: FieldKind.Boolean,
      array: FieldKind.Array,
      object: FieldKind.Object,
      location: FieldKind.Location,
      richtext: FieldKind.Richtext,
      color: FieldKind.Color,
    };

    const kind = typeToKindMap[type];
    return kind ? FIELD_REGISTRY[kind]?.display?.icon : undefined;
  }, []);

  const handleValueChange = useCallback((propertyKey: string, rowId: string, newValue: any) => {
    onDataChange?.(rowId, propertyKey, newValue);
  }, [onDataChange]);

  const handleDeleteField = useCallback(
    async (fieldKey: string) => {
      if (!bucket) {
        console.error("Bucket not found");
        return "Bucket not found";
      }

      try {
        await deleteBucketField({ 
          bucketId: idOf(bucket)!, 
          fieldKey, 
          bucket: bucket as unknown as BucketType 
        }).unwrap();
      } catch (error) {
        console.error("Error deleting bucket field:", error);
        return "Error deleting field";
      }
    },
    [bucket, deleteBucketField]
  );

  const onMoveLeft = useCallback(
    (fieldTitle: string) => {
      const oldIndex = fieldsOrder.indexOf(fieldTitle);
      const newOrder = moveElement(fieldsOrder, "left", fieldsOrder[oldIndex]);
      setFieldsOrder(newOrder);
    },
    [fieldsOrder, setFieldsOrder]
  );

  const onMoveRight = useCallback(
    (fieldTitle: string) => {
      const oldIndex = fieldsOrder.indexOf(fieldTitle);
      const newOrder = moveElement(fieldsOrder, "right", fieldsOrder[oldIndex]);
      setFieldsOrder(newOrder);
    },
    [fieldsOrder, setFieldsOrder]
  );

  const onSortAsc = useCallback(
    (fieldTitle: string) => {
      onSort?.({[fieldTitle]: 1});
    },
    [onSort]
  );

  const onSortDesc = useCallback(
    (fieldTitle: string) => {
      onSort?.({[fieldTitle]: -1});
    },
    [onSort]
  );

  useEffect(() => {
    if (!bucket?.properties) return;

    const propertyKeys = Object.keys(bucket.properties);
    
    if (fieldsOrder.length === 0) {
      setFieldsOrder(propertyKeys);
      return;
    }
    
    const newKeys = propertyKeys.filter(key => !fieldsOrder.includes(key));
    
    const removedKeys = fieldsOrder.filter(key => !propertyKeys.includes(key));
    
    if (newKeys.length > 0 || removedKeys.length > 0) {
      const validKeys = fieldsOrder.filter(key => propertyKeys.includes(key));
      setFieldsOrder([...validKeys, ...newKeys]);
    }

  }, [bucket?.properties, idOf(bucket)]);


  const renderIdCell = useCallback((params: { row: BucketDataRow; isFocused: boolean }) => {
    if (isSpacerRow(params.row)) return renderSpacer(params.row);
    const id = rowKey(params.row);
    return (
      <div className={styles.readonlyCell} title={id}>
        {id}
      </div>
    );
  }, [rowKey]);


  const createDeleteHandler = useCallback((fieldKey: string, isPrimaryField: boolean) => {
    if (isPrimaryField) return undefined;
    return () => handleDeleteField(fieldKey);
  }, [handleDeleteField]);

  const createPropertyRenderCell = useCallback((
    key: string,
    property: BucketProperty
  ) => {
    const cellConfig = key === keyField ? cellRegistry.readonly() : cellRegistry.get(property.type);
    const CellComponent = cellConfig.component;

    return (params: { row: BucketDataRow; isFocused: boolean }) => {
      if (isSpacerRow(params.row)) return renderSpacer(params.row);
      const id = rowKey(params.row);

      return (
        <CellComponent
          key={id}
          value={params.row[key]}
          propertyKey={key}
          property={property}
          rowId={id}
          onChange={(newValue) => handleValueChange(key, id, newValue)}
        />
      );
    };
  }, [handleValueChange, rowKey, keyField]);

  const createPropertyColumn = useCallback((
    key: string,
    property: BucketProperty,
    index: number,
    totalKeys: number
  ): TableColumn<BucketDataRow> => {
    const icon = getPropertyIcon(property.type);
    const isPrimaryField = bucket.primary === key;
    const moveRightAllowed = index < totalKeys - 1;
    const moveLeftAllowed = index > 0;

    return {
      key,
      header: (
        <ColumnHeader
          title={property.title || key}
          icon={icon}
          showDropdownIcon={true}
          fieldKey={key}
          onEdit={() => handleOpenEditField(key, property)}
          onMoveRight={moveRightAllowed ? onMoveRight : undefined}
          onMoveLeft={moveLeftAllowed ? onMoveLeft : undefined}
          onSortAsc={onSortAsc}
          onSortDesc={onSortDesc}
          onHide={onHideColumn}
          sortDirection={appliedSort?.[key]}
          onDelete={createDeleteHandler(key, isPrimaryField)}
        />
      ),
      width: "150px",
      minWidth: "150px",
      renderCell: createPropertyRenderCell(key, property),
    };
  }, [
    bucket.primary,
    getPropertyIcon,
    onMoveRight,
    onMoveLeft,
    onSortAsc,
    onSortDesc,
    createDeleteHandler,
    createPropertyRenderCell,
    handleOpenEditField,
    onHideColumn,
    appliedSort
  ]);

  const renderExpandCell = useCallback((params: {row: BucketDataRow; isFocused: boolean}) => {
    if (isSpacerRow(params.row)) return renderSpacer(params.row);
    return (
      <div className={cellStyles.expandCell}>
        <button
          type="button"
          className={cellStyles.expandButton}
          aria-label="Open entry"
          title="Open entry"
          onClick={e => {
            e.stopPropagation();
            onExpandRow?.(params.row);
          }}
        >
          <Icon name="pencil" size={14} />
        </button>
      </div>
    );
  }, [onExpandRow]);

  const renderCheckboxCell = useCallback((params: {row: BucketDataRow; isFocused: boolean}) => {
    if (isSpacerRow(params.row)) return renderSpacer(params.row);
    const isChecked = selectedEntries.has(rowKey(params.row));
    return (
      <div className={styles.checkboxCell}>
        <input
          type="checkbox"
          className={styles.rowCheckbox}
          aria-label={`Select entry ${rowKey(params.row)}`}
          checked={isChecked}
          onClick={(e) => e.stopPropagation()}
          onChange={(e) => {
            e.stopPropagation();
            if (isChecked) {
              deselectEntry(rowKey(params.row));
            } else {
              selectEntry(rowKey(params.row));
            }
          }}
        />
      </div>
    );
  }, [selectedEntries, selectEntry, deselectEntry, rowKey]);

  // Hoisted so the CellSelectionProvider and the rendered columns share one
  // ordered source; divergence would desync keyboard nav from the visible grid.
  const visibleOrderedKeys = useMemo((): string[] => {
    if (!bucket?.properties) return [];

    const propertyKeys = Object.keys(bucket.properties);
    const orderedKeys = fieldsOrder.filter(key => propertyKeys.includes(key));
    const newKeys = propertyKeys.filter(key => !fieldsOrder.includes(key));
    const finalOrderedKeys = [...orderedKeys, ...newKeys];

    return visibleColumns
      ? finalOrderedKeys.filter(key => visibleColumns[key] !== false)
      : finalOrderedKeys;
  }, [bucket?.properties, fieldsOrder, visibleColumns]);

  const orderedRowIds = useMemo(() => data.map(rowKey), [data, rowKey]);

  const propertyColumns = useMemo((): TableColumn<BucketDataRow>[] => {
    if (!bucket?.properties) return [];

    const idColumn: TableColumn<BucketDataRow> = {
      key: keyField,
      header: keyField,
      width: '250px',
      minWidth: '250px',
      renderCell: renderIdCell,
    };

    const propCols = visibleOrderedKeys.map((key, index) => {
      const property: BucketProperty = bucket.properties[key];
      return createPropertyColumn(key, property, index, visibleOrderedKeys.length);
    });

    return keyIsProperty ? propCols : [idColumn, ...propCols];
  }, [
    bucket?.properties,
    visibleOrderedKeys,
    renderIdCell,
    createPropertyColumn,
    keyField,
    keyIsProperty
  ]);

  const columns = useMemo((): TableColumn<BucketDataRow>[] => {
    const hasData = data.length > 0;
    const allSelected = hasData && data.every(row => selectedEntries.has(rowKey(row)));
    const someSelected = hasData && !allSelected && data.some(row => selectedEntries.has(rowKey(row)));

    const checkboxColumn: TableColumn<BucketDataRow> = {
      key: 'checkbox',
      header: (
        <div className={styles.checkboxCell}>
          <input
            type="checkbox"
            className={styles.rowCheckbox}
            aria-label="Select all loaded entries"
            checked={allSelected}
            disabled={!hasData}
            ref={el => { if (el) el.indeterminate = someSelected; }}
            onChange={() => {
              if (allSelected || someSelected) {
                resetSelection();
              } else {
                selectEntries(data.map(rowKey));
              }
            }}
          />
        </div>
      ),
      width: '40px',
      minWidth: '40px',
      renderCell: renderCheckboxCell,
    };

    const expandColumn: TableColumn<BucketDataRow> = {
      key: '__expand__',
      header: '',
      width: '40px',
      minWidth: '40px',
      renderCell: renderExpandCell,
    };

    return [checkboxColumn, expandColumn, ...propertyColumns];
  }, [data, selectedEntries, selectEntries, resetSelection, propertyColumns, renderCheckboxCell, renderExpandCell, rowKey]);


  const isFiltered = !!searchText || filterActive;

  if (!bucket?.properties) {
    return (
      <div className={styles.emptyState}>
        <p>No bucket schema available</p>
      </div>
    );
  }


  return (
<>
<div ref={tableContainerRef} className={styles.tableContainer}>
      <CellSelectionProvider
        editable={!!onDataChange}
        orderedColumnKeys={visibleOrderedKeys}
        orderedRowIds={orderedRowIds}
        containerRef={tableContainerRef}
        revealRow={revealRow}
      >
      <Table
        columns={columns}
        data={tableRows}
        cellClassName={styles.bucketCell}
        saveToLocalStorage={{ id: `bucket-table-${idOf(bucket)!}`, save: true }}
        fixedColumns={['checkbox', '__expand__', keyField]}
        noResizeableColumns={['checkbox', '__expand__']}
        loading={loading}
        skeletonRowCount={10}
        onRowClick={onRowClick ? handleRowClick : undefined}
        emptyState={isFiltered ? {
          title: searchText ? `No entries match “${searchText}”` : "No entries match the current filters",
          description: filterActive && searchText
            ? "Try a different search or remove some filters."
            : searchText
            ? "Try a different search."
            : "Try changing or removing the filters.",
          actions: onClearSearchAndFilter ? (
            <Button variant="outlined" onClick={onClearSearchAndFilter}>
              <Icon name="close" size={14} />
              {searchText && filterActive ? "Clear search and filters" : searchText ? "Clear search" : "Clear filters"}
            </Button>
          ) : undefined,
        } : onNewEntry ? {
          title: "This bucket is empty",
          description: "No entries yet. Add the first one to get started.",
          actions: (
            <Button variant="solid" onClick={onNewEntry}>
              <Icon name="plus" size={14} />
              New Entry
            </Button>
          ),
        } : undefined}
      />
      </CellSelectionProvider>
      <div className={`${styles.newFieldContainer} ${!loading && data.length === 0 && onNewEntry ? styles.newFieldContainerEmpty : ""}`}>
        <BucketFieldPopup
          onSaveAndClose={handleSaveAndClose}
          forbiddenFieldNames={forbiddenFieldNames}
          bucketProperties={bucket.properties as unknown as BucketType["properties"]}
        >
          {({onOpen}) => (
            <FlexElement className={styles.newFieldHeader} dimensionY={34} dimensionX="fill" onClick={onOpen} title="New field">
              <Icon name="plus" size={16} />
              <span className={styles.newFieldLabel}>New Field</span>
            </FlexElement>
          )}
        </BucketFieldPopup>
      </div>

    </div>
    {isLoadingMore && (
      <div className={styles.loadingMore}>
        <Icon name="refresh" size={14} className={styles.spinner} />
        <span>Loading more…</span>
      </div>
    )}
    <div className={styles.tableStatusBar}>
      <span className={styles.statusCount}>
        Showing {data.length} of {totalCount ?? data.length}
        {isFiltered ? " matching" : ""}
      </span>
      {selectedEntries.size > 0 && (
        <>
          <span className={styles.statusSeparator} aria-hidden="true">·</span>
          <span className={styles.statusSelected}>{selectedEntries.size} selected</span>
          {onSelectAllMatching &&
            hasMore &&
            (totalCount ?? 0) > selectedEntries.size &&
            data.length > 0 &&
            data.every(row => selectedEntries.has(rowKey(row))) && (
              <button
                type="button"
                className={styles.statusLink}
                onClick={handleSelectAllMatching}
                disabled={selectingAll}
              >
                {selectingAll ? "Selecting…" : `Select all ${totalCount}${isFiltered ? " matching" : ""} entries`}
              </button>
            )}
          <button type="button" className={styles.statusLink} onClick={resetSelection}>
            Clear selection
          </button>
        </>
      )}
    </div>
    {editingField && (
      <AddFieldModal
        isOpen={true}
        onClose={() => setEditingField(null)}
        initialFieldKind={editingField.kind}
        initialValues={editingField.formState}
        onSaveAndClose={handleEditSaveAndClose}
        forbiddenFieldNames={editForbiddenFieldNames}
        bucketProperties={bucket.properties as unknown as BucketType["properties"]}
      />
    )}
</>
  );
};

export default BucketTable;