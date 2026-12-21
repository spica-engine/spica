import {jwtDecode} from "jwt-decode";
import type {AuthTokenJWTPayload} from "../types/auth";

export const TOKEN_STORAGE_KEY = "token";

const storage = (): Storage | null => {
  try {
    return typeof window !== "undefined" ? window.localStorage : null;
  } catch {
    return null;
  }
};

export function normalizeToken(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let value = raw.trim();
  if (value.startsWith('"') && value.endsWith('"')) {
    try {
      const parsed = JSON.parse(value);
      value = typeof parsed === "string" ? parsed.trim() : "";
    } catch {
      return null;
    }
  }
  return value && value !== "null" && value !== "undefined" ? value : null;
}

export function getStoredToken(): string | null {
  return normalizeToken(storage()?.getItem(TOKEN_STORAGE_KEY));
}

export function storeToken(token: string): void {
  storage()?.setItem(TOKEN_STORAGE_KEY, token);
}

export function removeStoredToken(): void {
  storage()?.removeItem(TOKEN_STORAGE_KEY);
}

export function decodeToken(token: string | null | undefined): AuthTokenJWTPayload | null {
  if (!token) return null;
  try {
    return jwtDecode<AuthTokenJWTPayload>(token);
  } catch {
    return null;
  }
}
