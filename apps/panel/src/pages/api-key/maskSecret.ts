export function maskSecret(secret: string, visible = 4): string {
  if (secret.length <= visible) return "•".repeat(secret.length);
  return `${"•".repeat(8)}${secret.slice(-visible)}`;
}
