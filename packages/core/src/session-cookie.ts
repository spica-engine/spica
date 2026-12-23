import {posix} from "node:path";

export function sessionCookiePath(publicUrl: string | undefined, scope: "identity" | "user") {
  const prefix = publicUrl ? new URL(publicUrl).pathname : "/";
  return posix.join(prefix, "passport", scope, "session");
}
