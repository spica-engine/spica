import type { Activity } from "../../store/api";

export const ACTIVITY_ACTIONS = {
  1: "Insert",
  2: "Update",
  3: "Delete",
  4: "Partial update"
} as const;

export const ACTION_TYPE_OPTIONS = (
  Object.entries(ACTIVITY_ACTIONS) as [string, string][]
).map(([value, label]) => ({ value: Number(value), label }));

export const ACTIVITY_MODULE_OPTIONS = [
  { value: "bucket", label: "Bucket" },
  { value: "function", label: "Function" },
  { value: "storage", label: "Storage" },
  { value: "passport", label: "Access management" },
  { value: "secret", label: "Secret" },
  { value: "env-var", label: "Environment variable" },
  { value: "preference", label: "Settings" },
  { value: "dashboard", label: "Dashboard" },
  { value: "webhook", label: "Webhook" }
];

export function formatActivityAction(action: number | string | undefined | null): string {
  if (action === undefined || action === null) return "-";
  const label = ACTIVITY_ACTIONS[Number(action) as keyof typeof ACTIVITY_ACTIONS];
  return label ?? `Unknown (${action})`;
}

export function shortId(id: string | undefined): string {
  if (!id) return "";
  return id.length > 8 ? `…${id.slice(-6)}` : id;
}

function sentenceCase(value: string): string {
  const spaced = value.replace(/[-_]/g, " ");
  return spaced.charAt(0).toUpperCase() + spaced.slice(1).toLowerCase();
}

const PASSPORT_LABELS: Record<string, string> = {
  identity: "Identity",
  user: "User",
  policy: "Policy",
  apikey: "API key",
  strategy: "Strategy",
  "refresh-token": "Refresh token"
};

const MODULE_LABELS: Record<string, string> = {
  function: "Function",
  storage: "File",
  secret: "Secret",
  "env-var": "Environment variable",
  dashboard: "Dashboard",
  webhook: "Webhook"
};

/** A thing an activity points at whose display name has to be looked up. */
export type ResourceKind =
  | "bucket"
  | "function"
  | "entry"
  | "identity"
  | "user"
  | "policy"
  | "apikey"
  | "file"
  | "dashboard"
  | "webhook";

export type ResourceNameLookup = (kind: ResourceKind, id: string) => string | undefined;

const PASSPORT_KINDS: Record<string, ResourceKind> = {
  identity: "identity",
  user: "user",
  policy: "policy",
  apikey: "apikey"
};

const MODULE_KINDS: Record<string, ResourceKind> = {
  storage: "file",
  dashboard: "dashboard",
  webhook: "webhook"
};

/**
 * The record whose name is worth fetching for an activity row, besides the bucket or
 * function (those lists are loaded up front). `bucketId` is set for entries.
 */
export function activityNameTarget(
  resource: unknown
): { kind: ResourceKind; id: string; bucketId?: string } | undefined {
  if (!Array.isArray(resource)) return undefined;
  const [module, first, second, third] = resource.map(String);
  if (module === "bucket" && second === "data" && third) return { kind: "entry", id: third, bucketId: first };
  if (module === "passport" && PASSPORT_KINDS[first] && second) return { kind: PASSPORT_KINDS[first], id: second };
  if (MODULE_KINDS[module] && first) return { kind: MODULE_KINDS[module], id: first };
  return undefined;
}

function named(kind: ResourceKind, id: string | undefined, lookup?: ResourceNameLookup) {
  if (!id) return "";
  const name = lookup?.(kind, id)?.trim();
  return name ? `“${name}”` : shortId(id);
}

export function formatActivityResource(resource: unknown, lookup?: ResourceNameLookup): string {
  if (!Array.isArray(resource) || resource.length === 0) return "-";
  const [module, first, second, third] = resource.map(String);

  switch (module) {
    case "bucket":
      if (second === "data") {
        return third
          ? `Entry ${named("entry", third, lookup)} in bucket ${named("bucket", first, lookup)}`
          : `Entries in bucket ${named("bucket", first, lookup)}`;
      }
      return first ? `Bucket ${named("bucket", first, lookup)}` : "Bucket";
    case "function":
      return first ? `Function ${named("function", first, lookup)}` : "Function";
    case "passport": {
      const label = PASSPORT_LABELS[first] ?? sentenceCase(first ?? "passport");
      const kind = PASSPORT_KINDS[first];
      if (!second) return label;
      return `${label} ${kind ? named(kind, second, lookup) : shortId(second)}`;
    }
    case "preference":
      return first ? `${sentenceCase(first)} settings` : "Settings";
    default: {
      const label = MODULE_LABELS[module] ?? sentenceCase(module);
      const kind = MODULE_KINDS[module];
      if (!first) return label;
      return `${label} ${kind ? named(kind, first, lookup) : shortId(first)}`;
    }
  }
}

function getResourceLink(resource: string[]): string | null {
  const [module, id] = resource;
  switch (module) {
    case "preference":
      if (id === "passport") return "passport/settings";
      if (id === "bucket") return "bucket/settings";
      return null;
    case "bucket":
      return id ? `bucket/${id}` : null;
    case "storage":
      return id ? `storage-view/${id}` : null;
    case "function":
      return id ? `function/${id}` : null;
    case "passport":
      return id ? `passport/${id}` : null;
    case "secret":
      return "passport/secrets-and-variables/secrets";
    case "env-var":
      return "passport/secrets-and-variables/variables";
    default:
      return null;
  }
}

export function buildActivityLink(activity: Activity): string | null {
  if (Number(activity.action) === 3) return null;
  const resource = activity.resource;
  if (!Array.isArray(resource) || resource.length === 0) return null;
  return getResourceLink(resource);
}

export function toDateRange(begin: string, end: string): { begin?: string; end?: string } {
  if (!begin && !end) return {};
  const from = begin ? new Date(`${begin}T00:00:00`) : new Date(0);
  const to = end ? new Date(`${end}T23:59:59.999`) : new Date();
  return { begin: from.toISOString(), end: to.toISOString() };
}
