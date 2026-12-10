import {BadRequestException} from "@nestjs/common";
import {ApiKey} from "@spica-server/interface-passport-apikey";

export const DEFAULT_EXPIRES_IN = 60 * 60 * 24 * 90;
export const MAX_EXPIRES_IN = 60 * 60 * 24 * 365;
export const LAST_USED_REFRESH_INTERVAL_MS = 10 * 60 * 1000;

export interface ApiKeyOptions {
  realtime: boolean;
  expiresIn?: number;
  maxExpiresIn?: number;
}

export const APIKEY_OPTIONS = Symbol.for("APIKEY_OPTIONS");

export function isExpired(apiKey: ApiKey, now = new Date()) {
  return !apiKey.expires_at || new Date(apiKey.expires_at).getTime() <= now.getTime();
}

export function resolveExpiresAtUpdate(
  requested: Date | string | undefined,
  existing: Date | string | undefined,
  options: Pick<ApiKeyOptions, "expiresIn" | "maxExpiresIn">
) {
  if (!requested) {
    return existing ? new Date(existing) : resolveExpiresAt(undefined, options);
  }
  if (existing && new Date(requested).getTime() === new Date(existing).getTime()) {
    return new Date(existing);
  }
  return resolveExpiresAt(requested, options);
}

export function resolveExpiresAt(
  requested: Date | string | undefined,
  options: Pick<ApiKeyOptions, "expiresIn" | "maxExpiresIn">,
  now = new Date()
) {
  const maxExpiresIn = options.maxExpiresIn ?? MAX_EXPIRES_IN;
  const expiresIn = options.expiresIn ?? Math.min(DEFAULT_EXPIRES_IN, maxExpiresIn);

  if (!requested) {
    return new Date(now.getTime() + expiresIn * 1000);
  }

  const expiresAt = new Date(requested);
  if (expiresAt.getTime() <= now.getTime()) {
    throw new BadRequestException("expires_at must be in the future.");
  }
  if (expiresAt.getTime() > now.getTime() + maxExpiresIn * 1000) {
    throw new BadRequestException(
      `expires_at can not be more than ${maxExpiresIn} seconds from now.`
    );
  }
  return expiresAt;
}
