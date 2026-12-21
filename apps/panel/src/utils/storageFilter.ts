import {convertQuickDateToRange, convertToBytes} from "./storage";
import type {DataEngine} from "../store/api/statusApi";
import type {FilterInput} from "./serializeFilter";
import {allOf, compileStorageClause, type StorageClause} from "./storageQuery";

/** Values of the storage filter form (file types, size range, created-at range). */
export type TypeFilterValue = {
  type: string[];
  fileSize: {
    min: {value: number | null; unit: string};
    max: {value: number | null; unit: string};
  };
  quickdate: string | null;
  dateRange: {from: null | string; to: null | string};
};

export const STORAGE_TYPE_OPTIONS = [
  {value: "image/jpeg", label: "JPEG/JPG"},
  {value: "image/png", label: "PNG"},

  {value: "application/x-7z-compressed", label: "7Z"},
  {value: "video/x-msvideo", label: "AVI"},
  {value: "image/bmp", label: "BMP"},
  {value: "application/octet-stream", label: "Binary/Other"},
  {value: "text/csv", label: "CSV"},
  {value: "application/msword", label: "DOC"},
  {
    value: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    label: "DOCX"
  },
  {value: "audio/flac", label: "FLAC"},
  {value: "image/gif", label: "GIF"},
  {value: "application/gzip", label: "GZ"},
  {value: "image/heic", label: "HEIC"},
  {value: "text/html", label: "HTML"},
  {value: "text/javascript", label: "JavaScript"},
  {value: "video/x-matroska", label: "MKV"},
  {value: "video/quicktime", label: "MOV"},
  {value: "audio/mpeg", label: "MP3"},
  {value: "video/mp4", label: "MP4"},
  {value: "application/pdf", label: "PDF"},
  {value: "application/vnd.ms-powerpoint", label: "PPT"},
  {
    value: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    label: "PPTX"
  },
  {value: "application/x-rar-compressed", label: "RAR"},
  {value: "image/svg+xml", label: "SVG"},
  {value: "application/x-tar", label: "TAR"},
  {value: "image/tiff", label: "TIFF"},
  {value: "text/plain", label: "TXT"},
  {value: "audio/wav", label: "WAV"},
  {value: "video/webm", label: "WEBM"},
  {value: "image/webp", label: "WEBP"},
  {value: "application/vnd.ms-excel", label: "XLS"},
  {
    value: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    label: "XLSX"
  },
  {value: "application/zip", label: "ZIP"}
];

export const STORAGE_SIZE_UNITS: string[] = ["KB", "MB", "GB", "TB"];

export const STORAGE_CREATED_AT_PRESETS = [
  {value: "last_1_hour", label: "Last 1 Hour"},
  {value: "last_6_hour", label: "Last 6 Hour"},
  {value: "last_12_hour", label: "Last 12 Hour"},
  {value: "last_24_hour", label: "Last 24 Hour"},
  {value: "last_2_days", label: "Last 2 Days"},
  {value: "last_7_days", label: "Last 7 Days"},
  {value: "last_14_days", label: "Last 14 Days"},
  {value: "last_28_days", label: "Last 28 Days"},
  {value: "today", label: "Today"},
  {value: "yesterday", label: "Yesterday"},
  {value: "this_week", label: "This Week"},
  {value: "last_week", label: "Last Week"}
] as const;

export type StorageFilterQuery = FilterInput;

const STORAGE_FILTER_TEMPLATE: TypeFilterValue = {
  type: [],
  fileSize: {
    min: {
      value: null,
      unit: "MB"
    },
    max: {
      value: null,
      unit: "MB"
    }
  },
  quickdate: null,
  dateRange: {
    from: null,
    to: null
  }
};

const sortTypes = (types: string[]) =>
  [...types].filter(Boolean).sort((first, second) => first.localeCompare(second));

export const cloneStorageFilterValues = (filter: TypeFilterValue): TypeFilterValue => ({
  type: [...filter.type],
  fileSize: {
    min: {
      value: filter.fileSize.min.value,
      unit: filter.fileSize.min.unit
    },
    max: {
      value: filter.fileSize.max.value,
      unit: filter.fileSize.max.unit
    }
  },
  quickdate: filter.quickdate,
  dateRange: {
    from: filter.dateRange.from,
    to: filter.dateRange.to
  }
});

export const createStorageFilterDefaultValues = (): TypeFilterValue =>
  cloneStorageFilterValues(STORAGE_FILTER_TEMPLATE);

const areTypeSelectionsEqual = (first: string[], second: string[]): boolean => {
  const a = sortTypes(first);
  const b = sortTypes(second);

  if (a.length !== b.length) {
    return false;
  }

  return a.every((value, index) => value === b[index]);
};

export const areStorageFiltersEqual = (first: TypeFilterValue, second: TypeFilterValue): boolean => {
  if (!areTypeSelectionsEqual(first.type, second.type)) {
    return false;
  }

  if (
    first.fileSize.min.value !== second.fileSize.min.value ||
    first.fileSize.min.unit !== second.fileSize.min.unit ||
    first.fileSize.max.value !== second.fileSize.max.value ||
    first.fileSize.max.unit !== second.fileSize.max.unit
  ) {
    return false;
  }

  if (first.quickdate !== second.quickdate) {
    return false;
  }

  return first.dateRange.from === second.dateRange.from && first.dateRange.to === second.dateRange.to;
};

export const isDefaultStorageFilter = (filter: TypeFilterValue): boolean =>
  areStorageFiltersEqual(filter, STORAGE_FILTER_TEMPLATE);

const ensureDate = (value: Date | string | null | undefined): Date | null => {
  if (!value) return null;
  return value instanceof Date ? value : new Date(value);
};

const DIRECTORY_TYPE = "inode/directory";

const fileOnly = (condition: StorageClause): StorageClause =>
  allOf([{kind: "notEqual", field: "content.type", value: DIRECTORY_TYPE}, condition])!;

export const buildStorageFilterQuery = (
  filter: TypeFilterValue,
  engine?: DataEngine
): StorageFilterQuery | null => {
  const clauses: StorageClause[] = [];
  const defaultFilter = STORAGE_FILTER_TEMPLATE;

  if (filter.type.length > 0 && !areTypeSelectionsEqual(filter.type, defaultFilter.type)) {
    clauses.push(fileOnly({kind: "in", field: "content.type", values: filter.type}));
  }

  const minBytes =
    filter.fileSize.min.value !== null
      ? convertToBytes(filter.fileSize.min.value, filter.fileSize.min.unit)
      : null;
  const maxBytes =
    filter.fileSize.max.value !== null
      ? convertToBytes(filter.fileSize.max.value, filter.fileSize.max.unit)
      : null;

  const hasCustomSize =
    (filter.fileSize.min.value !== defaultFilter.fileSize.min.value ||
      filter.fileSize.min.unit !== defaultFilter.fileSize.min.unit) ||
    (filter.fileSize.max.value !== defaultFilter.fileSize.max.value ||
      filter.fileSize.max.unit !== defaultFilter.fileSize.max.unit);

  if (hasCustomSize && (minBytes !== null || maxBytes !== null)) {
    clauses.push(
      fileOnly({
        kind: "range",
        field: "content.size",
        ...(minBytes !== null ? {gte: minBytes} : {}),
        ...(maxBytes !== null ? {lte: maxBytes} : {})
      })
    );
  }

  let dateRange: {from: Date | null; to: Date | null} | null = null;

  if (filter.quickdate) {
    dateRange = convertQuickDateToRange(filter.quickdate);
  } else if (filter.dateRange.from || filter.dateRange.to) {
    dateRange = {
      from: ensureDate(filter.dateRange.from),
      to: ensureDate(filter.dateRange.to)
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

  return compileStorageClause(engine, allOf(clauses));
};
