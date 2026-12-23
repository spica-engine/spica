export function sessionCookiePath(publicUrl: string | undefined, scope: "identity" | "user") {
  const prefix = publicUrl ? new URL(publicUrl).pathname.replace(/\/+$/, "") : "";
  return `${prefix}/passport/${scope}/session`;
}
