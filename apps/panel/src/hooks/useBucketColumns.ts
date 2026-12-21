import {useMemo, useEffect} from "react";
import type {BucketType} from "../store/api/bucketApi";
import useLocalStorage from "./useLocalStorage";

import {DEFAULT_KEY_FIELD} from "../utils/recordKey";
// Types whose values can't be matched with a case-insensitive text regex.
// Everything else (string, textarea, richtext, color, hash, encrypted, and any
// custom scalar text field) is treated as searchable.
const NON_SEARCHABLE_TYPES = new Set([
  "relation",
  "location",
  "object",
  "array",
  "multiselect",
  "json",
  "storage",
  "boolean",
  "number",
  "date",
  "uuid",
  "integer",
  "bigint"
]);

export type ColumnType = {
  key: string;
  header: string;
  [property: string]: any;
};

interface UseBucketColumnsResult {
  formattedColumns: ColumnType[];
  filteredColumns: ColumnType[];
  visibleColumns: {[key: string]: boolean};
  searchableColumns: string[];
  toggleColumn: (key?: string) => void;
}

export function useBucketColumns(
  bucket: BucketType | undefined,
  bucketId: string,
  keyField: string = DEFAULT_KEY_FIELD
): UseBucketColumnsResult {
  const [fieldsOrder] = useLocalStorage<string[]>(`${bucketId}-fields-order`, []);

  const formattedColumns: ColumnType[] = useMemo(() => {
    const entries = Object.entries(bucket?.properties ?? {});
    const propertyByKey = new Map(entries);
    const orderedKeys = [
      ...fieldsOrder.filter(orderKey => propertyByKey.has(orderKey)),
      ...entries.map(([key]) => key).filter(key => !fieldsOrder.includes(key))
    ];
    const orderedColumns = orderedKeys.map(key => propertyByKey.get(key)!);

    const keyIsProperty = propertyByKey.has(keyField);

    return [
      ...(keyIsProperty
        ? []
        : [
            {
              header: keyField,
              key: keyField,
              showDropdownIcon: true,
              sticky: true,
              width: "230px",
              resizable: false,
              fixed: true,
              selectable: false
            }
          ]),
      ...orderedColumns.map(i => ({
        ...i,
        header: i.title,
        key: i.title,
        showDropdownIcon: true
      }))
    ] as ColumnType[];
  }, [bucket, fieldsOrder, keyField]);

  const searchableColumns = useMemo(
    () =>
      // Derive from bucket.properties directly (not formattedColumns) so the
      // regex filter targets the real property KEY the document is stored under.
      // formattedColumns exposes `key: title`, which silently breaks search
      // whenever a field's title differs from its key (e.g. an "id" field).
      // Blocklist structural / non-text types instead of allow-listing a few
      // string types, so text-like fields (color, hash, encrypted, and any
      // custom scalar text field) are all searched.
      Object.entries(bucket?.properties ?? {})
        .filter(([, prop]: [string, any]) => !NON_SEARCHABLE_TYPES.has(prop?.type))
        .map(([key]) => key),
    [bucket]
  );

  const defaultVisibleColumns = useMemo(
    () => Object.fromEntries(formattedColumns.map(col => [col.key, true])),
    [formattedColumns]
  );

  const visibleColumnsStorageKey = `${bucketId}-visible-columns`;
  const [visibleColumns, setVisibleColumns] = useLocalStorage<{[key: string]: boolean}>(
    visibleColumnsStorageKey,
    defaultVisibleColumns
  );

  const filteredColumns = useMemo(
    () => formattedColumns.filter(column => visibleColumns?.[column.key]),
    [formattedColumns, visibleColumns]
  );

  useEffect(() => {
    if (!bucketId || !formattedColumns.length) return;

    const currentVisibleKeys = Object.keys(
      (visibleColumns as unknown as {[key: string]: boolean}) || {}
    );
    const defaultKeys = Object.keys(defaultVisibleColumns);
    const newColumns = defaultKeys.filter(key => !currentVisibleKeys.includes(key));

    if (newColumns.length > 0) {
      setVisibleColumns({
        ...visibleColumns,
        ...Object.fromEntries(newColumns.map(key => [key, true]))
      });
    }
  }, [bucketId, defaultVisibleColumns, formattedColumns]);

  const toggleColumn = (key?: string) => {
    if (key) {
      setVisibleColumns({
        ...visibleColumns,
        [key]: !visibleColumns[key]
      });
      return;
    }

    const keyColumnKey = (bucket?.properties?.[keyField] as {title?: string} | undefined)?.title ?? keyField;
    const hasHiddenColumns = formattedColumns.some(col => visibleColumns?.[col.key] === false);

    if (hasHiddenColumns) {
      setVisibleColumns({...visibleColumns, ...defaultVisibleColumns});
    } else {
      // Hide all columns except the key
      setVisibleColumns(
        Object.fromEntries(formattedColumns.map(col => [col.key, col.key === keyColumnKey]))
      );
    }
  };

  return {
    formattedColumns,
    filteredColumns,
    visibleColumns,
    searchableColumns,
    toggleColumn
  };
}


