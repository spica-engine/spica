import {isRejectedWithValue, type Middleware} from "@reduxjs/toolkit";

export type ErrorNotifier = (message: string) => void;

let notifier: ErrorNotifier | null = null;

export function setErrorNotifier(next: ErrorNotifier | null): void {
  notifier = next;
}

const SILENT_CACHE_KEY_PREFIX = "silent-errors:";

export const silentErrors = (name: string) => ({fixedCacheKey: `${SILENT_CACHE_KEY_PREFIX}${name}`});

const SILENT_ENDPOINTS = new Set<string>([
  "login",
  "verifyAuthFactor",
  "getStrategyLoginUrl",
  "logout",
  "startFactorVerification",
  "completeFactorVerification",
  "createEnvVar",
  "updateEnvVar",
  "createSecret",
  "updateSecret",
  "createApiKey",
  "updateApiKey",
  "deleteWebhook",
  "createFunction",
  "deleteFunction",
  "deleteDashboard",
  "updateBucket",
  "updateBucketHistory",
  "updateBucketLimitation",
  "updateBucketLimitationFields",
  "updateBucketRules",
  "createBucketField",
  "createBucketEntry",
  "updateBucketEntry",
  "updateFunction",
  "updateFunctionIndex",
  "updateFunctionTriggers",
  "deleteAuthFactor",
  "deleteUserAuthFactor",
  "deleteBucketHistory",
  "addIdentityPolicy",
  "removeIdentityPolicy",
  "addUserPolicy",
  "removeUserPolicy",
  "addApiKeyPolicy",
  "removeApiKeyPolicy",
  "createIdentity",
  "updateIdentity",
  "createUser",
  "updateUser"
]);

export function silenceErrorsFor(...endpointNames: string[]): void {
  endpointNames.forEach(name => SILENT_ENDPOINTS.add(name));
}

export function extractErrorMessage(payload: unknown): string {
  const error = payload as {status?: unknown; data?: any; error?: unknown} | null | undefined;
  const data = error?.data;
  if (typeof data === "string" && data.trim()) return data;
  const message = data?.message;
  if (Array.isArray(message) && message.length) return message.join(", ");
  if (typeof message === "string" && message.trim()) return message;
  if (typeof data?.error === "string" && data.error.trim()) return data.error;
  if (typeof error?.error === "string" && error.error.trim()) return error.error;
  if (typeof error?.status === "number") return `Request failed with status ${error.status}`;
  return "Request failed";
}

type RejectedMeta = {
  arg?: {type?: string; endpointName?: string; fixedCacheKey?: string};
};

export function shouldNotify(action: {payload?: unknown; meta?: unknown}): boolean {
  const arg = (action.meta as RejectedMeta | undefined)?.arg;
  if (arg?.type !== "mutation") return false;
  if (arg.endpointName && SILENT_ENDPOINTS.has(arg.endpointName)) return false;
  if (arg.fixedCacheKey?.startsWith(SILENT_CACHE_KEY_PREFIX)) return false;
  if ((action.payload as {status?: unknown} | undefined)?.status === 401) return false;
  return true;
}

export const errorToastMiddleware: Middleware = () => next => action => {
  if (isRejectedWithValue(action) && shouldNotify(action)) {
    notifier?.(extractErrorMessage(action.payload));
  }
  return next(action);
};
