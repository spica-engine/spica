export const LOGIN_PATH = "/passport/identify";
export const DEFAULT_AFTER_LOGIN = "/dashboard";

type LocationLike = {pathname: string; search?: string; hash?: string};

export function toReturnTo(location: LocationLike): string {
  return `${location.pathname}${location.search ?? ""}${location.hash ?? ""}`;
}

export function resolveReturnTo(state: unknown): string {
  const from = (state as {from?: unknown} | null | undefined)?.from;
  if (typeof from !== "string") return DEFAULT_AFTER_LOGIN;
  if (!from.startsWith("/") || from.startsWith("//") || from.startsWith("/\\")) {
    return DEFAULT_AFTER_LOGIN;
  }
  if (from === "/" || from.startsWith(LOGIN_PATH)) return DEFAULT_AFTER_LOGIN;
  return from;
}
