import {BadRequestException} from "@nestjs/common";
import {ApiKey} from "@spica-server/interface-passport-apikey";

export const LAST_USED_REFRESH_INTERVAL_MS = 10 * 60 * 1000;

export function isExpired(apiKey: ApiKey, now = new Date()) {
  return !!apiKey.expires_at && new Date(apiKey.expires_at).getTime() <= now.getTime();
}

export function resolveExpiresAt(requested: Date | string | undefined, now = new Date()) {
  if (!requested) {
    return undefined;
  }
  const expiresAt = new Date(requested);
  if (expiresAt.getTime() <= now.getTime()) {
    throw new BadRequestException("expires_at must be in the future.");
  }
  return expiresAt;
}

export function resolveExpiresAtUpdate(
  requested: Date | string | undefined,
  existing: Date | string | undefined
) {
  if (!requested) {
    return existing ? new Date(existing) : undefined;
  }
  if (existing && new Date(requested).getTime() === new Date(existing).getTime()) {
    return new Date(existing);
  }
  return resolveExpiresAt(requested);
}
