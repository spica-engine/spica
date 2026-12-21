import {formatNumber} from "../../../../utils/numberInput";
import {displayString, formatDateTime} from "../../../../utils/displayText";

export {richTextToPlain} from "../../../../utils/displayText";

export function isEmptyValue(value: unknown): boolean {
  if (value === null || value === undefined || value === "") return true;
  if (Array.isArray(value)) return value.length === 0;
  return false;
}

export function singleLine(text: string): string {
  return text.replace(/\s*[\r\n]+\s*/g, " ⏎ ").trim();
}

function scalarText(value: unknown): string {
  if (typeof value === "number") return formatNumber(value);
  if (typeof value === "string") return displayString(value);
  if (value instanceof Date) return formatDateTime(value);
  return String(value);
}

function nestedSummary(value: unknown): string {
  if (Array.isArray(value)) return value.length ? `[${value.length}]` : "[]";
  if (value && typeof value === "object") return Object.keys(value).length ? "{…}" : "{}";
  if (value === null) return "null";
  return scalarText(value);
}

export function summarizeObject(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (Array.isArray(value)) return summarizeArray(value);
  if (typeof value !== "object") return scalarText(value);
  return Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .map(([key, v]) => `${key}: ${nestedSummary(v)}`)
    .join(" · ");
}

export function summarizeArray(value: unknown[]): string {
  return value.map(item => nestedSummary(item)).join(", ");
}

export function summarizeJson(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (Array.isArray(value)) return `[${summarizeArray(value)}]`;
  if (typeof value === "object") return `{${summarizeObject(value)}}`;
  return scalarText(value);
}

export function prettyJson(value: unknown): string {
  if (value === null || value === undefined) return "";
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return Array.isArray(value) ? "[…]" : "{…}";
  }
}

export function arrayItemLabel(item: unknown): string {
  if (item === null || item === undefined) return "";
  if (Array.isArray(item)) return `[${item.length}]`;
  if (typeof item === "object") {
    const entries = Object.entries(item as Record<string, unknown>);
    const text = entries.find(([, v]) => typeof v === "string" && v.trim() !== "");
    if (text) return displayString(text[1] as string);
    const scalar = entries.find(([, v]) => v !== null && typeof v !== "object");
    if (scalar) return `${scalar[0]}: ${scalarText(scalar[1])}`;
    return entries.length ? "{…}" : "{}";
  }
  return scalarText(item);
}

export type LatLng = {lat: number; lng: number};

export function toLatLng(value: unknown): LatLng | null {
  if (!value || typeof value !== "object") return null;
  const v = value as {coordinates?: unknown; lat?: unknown; lng?: unknown};
  if (Array.isArray(v.coordinates) && v.coordinates.length >= 2) {
    const [lng, lat] = v.coordinates as unknown[];
    if (typeof lat === "number" && typeof lng === "number") return {lat, lng};
    return null;
  }
  if (typeof v.lat === "number" && typeof v.lng === "number") return {lat: v.lat, lng: v.lng};
  return null;
}

export function toGeoPoint(latLng: LatLng): {type: "Point"; coordinates: [number, number]} {
  return {type: "Point", coordinates: [latLng.lng, latLng.lat]};
}

export function formatLatLng(latLng: LatLng | null): string {
  if (!latLng) return "";
  const round = (n: number) => String(Math.round(n * 1e5) / 1e5);
  return `${round(latLng.lat)}, ${round(latLng.lng)}`;
}

const HEX = /^#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

export function normalizeHexColor(value: unknown): string | null {
  const raw = typeof value === "string" ? value : (value as {hex?: unknown})?.hex;
  if (typeof raw !== "string") return null;
  const text = raw.trim();
  const withHash = text.startsWith("#") ? text : `#${text}`;
  return HEX.test(withHash) ? withHash.toLowerCase() : null;
}

export function toSixDigitHex(hex: string): string {
  const body = hex.slice(1);
  if (body.length === 3 || body.length === 4) {
    return `#${body
      .slice(0, 3)
      .split("")
      .map(c => c + c)
      .join("")}`;
  }
  return `#${body.slice(0, 6)}`;
}

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

export function buildMergePatchValue(oldValue: unknown, newValue: unknown): unknown {
  if (!isPlainObject(oldValue) || !isPlainObject(newValue)) return newValue;
  const patch: Record<string, unknown> = {};
  for (const key of Object.keys(newValue)) {
    patch[key] = key in oldValue ? buildMergePatchValue(oldValue[key], newValue[key]) : newValue[key];
  }
  for (const key of Object.keys(oldValue)) {
    if (!(key in newValue)) patch[key] = null;
  }
  return patch;
}

export function sameValue(a: unknown, b: unknown): boolean {
  try {
    return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
  } catch {
    return false;
  }
}

/**
 * Accessible name for a click-to-edit cell that shows nothing. A filled cell is named by its
 * visible text; an empty one would otherwise be an unnamed button for screen readers.
 */
export function emptyCellLabel(value: unknown, fieldName: string): {"aria-label"?: string} {
  return isEmptyValue(value) ? {"aria-label": `${fieldName}, empty`} : {};
}
