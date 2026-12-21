export type FilterFieldType =
  | 'string'
  | 'number'
  | 'bigint'
  | 'date'
  | 'boolean'
  | 'enum'
  | 'id'
  | 'relation'
  /** A list of plain values (strings, numbers, dates, booleans). `itemType` says which. */
  | 'array'
  /** A stored file (its URL). */
  | 'file'
  /** A GeoJSON point. */
  | 'location'
  /** Free-form JSON. */
  | 'json';

/** The value types an `array` field can hold. */
export type FilterArrayItemType = 'string' | 'number' | 'date' | 'boolean';

export interface FilterField {
  key: string;
  label: string;
  type: FilterFieldType;
  enumOptions?: { label: string; value: string | number }[];
  /** Related bucket id — required for `relation` fields to drive the picker. */
  relationBucketId?: string;
  /** For `array` fields: the type of the items. */
  itemType?: FilterArrayItemType;
  /** Group heading in the field picker, e.g. the parent object of a nested field. */
  group?: string;
}

export interface FilterConditionRow {
  id: string;
  logicalOp: 'AND' | 'OR';
  field: string;
  operator: string;
  value: string;
}

export interface SortField {
  key: string;
  label: string;
}

export interface SortRow {
  id: string;
  field: string;
  direction: 'asc' | 'desc';
}
