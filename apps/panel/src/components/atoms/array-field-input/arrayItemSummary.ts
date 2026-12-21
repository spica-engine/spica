import {displayString, formatDateTime} from "../../../utils/displayText";

const MAX_SUMMARY_LENGTH = 60;

const isPrimitive = (value: unknown) =>
  typeof value === "string" || typeof value === "number" || typeof value === "boolean";

function summarizeScalar(value: unknown): string {
  if (typeof value === "string") return displayString(value);
  if (value instanceof Date) return formatDateTime(value);
  return String(value);
}

/**
 * One line that tells collapsed object items apart: plain values in schema order, dates
 * in local time, rich text as plain text. A true boolean shows its field name ("done"),
 * a false one is left out, so the line doesn't fill up with "true · false".
 */
export function summarizeArrayItem(item: unknown, properties?: Record<string, unknown>): string {
  if (isPrimitive(item)) return summarizeScalar(item);
  if (!item || typeof item !== "object" || Array.isArray(item)) return "";
  const record = item as Record<string, unknown>;
  const keys = properties ? Object.keys(properties) : Object.keys(record);
  const parts: string[] = [];
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "boolean") {
      if (value) parts.push(key);
      continue;
    }
    if (!(isPrimitive(value) || value instanceof Date) || value === "") continue;
    const text = summarizeScalar(value);
    if (text) parts.push(text);
  }
  const summary = parts.join(" · ");
  return summary.length > MAX_SUMMARY_LENGTH ? `${summary.slice(0, MAX_SUMMARY_LENGTH - 1)}…` : summary;
}
