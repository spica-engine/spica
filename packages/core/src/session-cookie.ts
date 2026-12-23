import {posix} from "node:path";

export function sessionCookiePaths(publicUrl: string | undefined, scope: "identity" | "user") {
  const path = `/passport/${scope}/session`;
  const prefix = publicUrl ? new URL(publicUrl).pathname : "/";
  // A proxy may also serve the API at the root of a host, even though the public URL has a prefix.
  return [...new Set([path, posix.join(prefix, path)])];
}
