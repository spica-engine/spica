import {ResourceModule} from "./types";

export function isSkippable(mod: ResourceModule, error: unknown): boolean {
  const e = error as {status?: number; response?: {status?: number}} | undefined;
  return !!mod.skipWhenForbidden && (e?.status ?? e?.response?.status) === 403;
}

export function missingPermissionWarning(mod: ResourceModule, action: "index" | "update"): string {
  return `missing ${mod.name}:${action} permission, skipping ${mod.name}`;
}
