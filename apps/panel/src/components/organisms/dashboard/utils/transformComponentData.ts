import type {ChartData} from "chart.js";

/**
 * Checks whether the API response is already in Chart.js format
 * (has `labels` and/or `datasets` at the top level).
 */
function isChartJsFormat(response: any): boolean {
  return response && Array.isArray(response.datasets);
}

/**
 * If the API response is already Chart.js format (`{ labels, datasets }`),
 * return it directly. Otherwise transform a raw row-based response
 * (`{ data: [...rows], displayedColumns }`) into Chart.js format.
 *
 * Transformation strategy:
 *  - Pick the first date-like or string column as x-axis labels.
 *  - Collect all numeric columns as individual datasets.
 *  - Boolean columns are cast to 0 / 1 so they can be charted.
 */
export function normalizeChartData(response: any): ChartData {
  if (!response) return {labels: [], datasets: []};

  // Already Chart.js format
  if (isChartJsFormat(response)) {
    return {
      labels: response.labels ?? [],
      datasets: response.datasets,
    };
  }

  const seriesData = numericSeries(response);
  if (seriesData) {
    return {
      labels: Array.isArray(response.labels) ? response.labels : seriesData[0].map((_, i) => String(i + 1)),
      datasets: seriesData.map((data, idx) => ({
        label: seriesData.length > 1 ? `Series ${idx + 1}` : response.title ?? "Value",
        data,
        backgroundColor: data.map((_, i) => COLORS[(idx + i) % COLORS.length]),
      })),
    };
  }

  const rows: Record<string, any>[] = Array.isArray(response.data)
    ? response.data
    : Array.isArray(response)
      ? response
      : [];

  if (rows.length === 0 || !rows.every(isPlainObject)) return {labels: [], datasets: []};

  const allKeys = Object.keys(rows[0]);

  // Classify columns
  const labelKey = findLabelKey(rows, allKeys);
  const numericKeys = allKeys.filter(
    (k) => k !== labelKey && rows.some((r) => typeof r[k] === "number" || typeof r[k] === "boolean")
  );

  const labels = rows.map((r) => formatLabel(r[labelKey]));

  const datasets = numericKeys.map((key, idx) => ({
    label: prettifyKey(key),
    data: rows.map((r) => {
      const v = r[key];
      if (typeof v === "boolean") return v ? 1 : 0;
      return typeof v === "number" ? v : 0;
    }),
    borderColor: COLORS[idx % COLORS.length],
    backgroundColor: COLORS[idx % COLORS.length] + "66",
  }));

  return {labels, datasets};
}

export function componentUrlError(url: string): string | null {
  const value = url.trim();
  if (!value) return "URL is required";
  if (value.startsWith("/") && !value.startsWith("//") && !/\s/.test(value)) return null;
  try {
    const parsed = new URL(value);
    if ((parsed.protocol === "http:" || parsed.protocol === "https:") && parsed.hostname) return null;
  } catch {
    return 'Enter a full http(s) URL or an API path starting with "/", e.g. /fn-execute/stats';
  }
  return 'Enter a full http(s) URL or an API path starting with "/", e.g. /fn-execute/stats';
}

const CHART_SHAPE_HINT =
  'Expected {"labels": [...], "datasets": [{"label": "...", "data": [1, 2, 3]}]} or {"data": [{"date": "...", "value": 1}]}';

export function detectDataShapeProblem(type: string, response: any): string | null {
  if (response == null || (typeof response === "object" && Object.keys(response).length === 0)) {
    return "The component URL returned no data.";
  }
  if (typeof response !== "object") {
    return "The component URL did not return JSON.";
  }
  switch (type) {
    case "table": {
      const {data, columns} = normalizeTableData(response);
      if (!Array.isArray(response.data) && !Array.isArray(response)) {
        return 'Data shape not recognized. Expected {"data": [{...}], "displayedColumns": ["..."]}';
      }
      if (data.length === 0 && columns.length === 0) return "The table has no rows.";
      return null;
    }
    case "card":
      return response.title || response.description || Array.isArray(response.inputs) || response.button
        ? null
        : 'Data shape not recognized. Expected {"title": "...", "description": "...", "inputs": [...], "button": {...}}';
    case "statistic":
      return response.main && typeof response.main === "object"
        ? null
        : 'Data shape not recognized. Expected {"main": {"title": "...", "value": "..."}, "difference": {...}}';
    default: {
      const chart = normalizeChartData(response);
      const hasPoints = chart.datasets.some(dataset => Array.isArray(dataset.data) && dataset.data.length > 0);
      return hasPoints ? null : `Data shape not recognized. ${CHART_SHAPE_HINT}`;
    }
  }
}

/**
 * Normalise a table-type API response.
 * Supports both `columns` and `displayedColumns` property names.
 */
export function normalizeTableData(response: any): {data: any[]; columns: string[]} {
  if (!response) return {data: [], columns: []};

  const data: any[] = Array.isArray(response.data)
    ? response.data
    : Array.isArray(response)
      ? response
      : [];

  const columns: string[] =
    response.displayedColumns ??
    response.columns ??
    (data.length > 0 ? Object.keys(data[0]) : []);

  return {data, columns};
}

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

function isPlainObject(value: unknown): value is Record<string, any> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function numericSeries(response: any): number[][] | null {
  const data = response?.data;
  if (!Array.isArray(data) || data.length === 0) return null;
  if (data.every(value => typeof value === "number")) return [data];
  if (data.every(value => Array.isArray(value) && value.every(item => typeof item === "number"))) return data;
  return null;
}

/** Pick the best column to use as x-axis labels (prefer date, then string). */
function findLabelKey(rows: Record<string, any>[], keys: string[]): string {
  // Prefer a column whose name hints at time
  const timeHints = ["date", "time", "created", "updated", "start", "end", "timestamp"];
  const dateKey = keys.find(
    (k) =>
      timeHints.some((h) => k.toLowerCase().includes(h)) &&
      typeof rows[0][k] === "string"
  );
  if (dateKey) return dateKey;

  // Prefer first string column that looks like an identifier
  const idHints = ["id", "name", "title", "label", "key"];
  const idKey = keys.find(
    (k) =>
      idHints.some((h) => k.toLowerCase().includes(h)) &&
      typeof rows[0][k] === "string"
  );
  if (idKey) return idKey;

  // Fall back to first string column
  const strKey = keys.find((k) => typeof rows[0][k] === "string");
  if (strKey) return strKey;

  // Absolute fallback: first column
  return keys[0];
}

function formatLabel(value: any): string {
  if (value == null) return "";
  if (typeof value === "string" && !isNaN(Date.parse(value)) && value.includes("T")) {
    return new Date(value).toLocaleDateString();
  }
  return String(value);
}

function prettifyKey(key: string): string {
  return key
    .replace(/_/g, " ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

const COLORS = [
  "#4e79a7",
  "#f28e2b",
  "#e15759",
  "#76b7b2",
  "#59a14f",
  "#edc948",
  "#b07aa1",
  "#ff9da7",
  "#9c755f",
  "#bab0ac",
];
