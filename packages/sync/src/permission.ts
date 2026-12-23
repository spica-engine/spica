import {ResourceModule} from "./types";

interface RequestError {
  status?: number;
  message?: string;
  data?: {message?: string};
  response?: {status?: number; data?: {message?: string}};
}

export function isSkippable(mod: ResourceModule, error: unknown): boolean {
  const e = error as RequestError | undefined;
  return !!mod.skipWhenForbidden && (e?.status ?? e?.response?.status) === 403;
}

export function skipWarning(mod: ResourceModule, error: unknown, slug?: string): string {
  const e = error as RequestError;
  // The devkit clients prefix `message` with the status, so the response body comes first.
  const reason = e.data?.message ?? e.response?.data?.message ?? e.message;
  const target = slug ? `${mod.name} ${slug}` : mod.name;
  return `${reason.replace(/ on resource\s*$/, "")}, skipping ${target}`;
}
