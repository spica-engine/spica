const ELLIPSIS = "…";

export function middleTruncate(text: string, maxLength: number): string {
  if (!text) return "";
  if (maxLength <= 1) return text.length > maxLength ? ELLIPSIS : text;
  if (text.length <= maxLength) return text;

  const isFolder = text.endsWith("/");
  const base = isFolder ? text.slice(0, -1) : text;
  const dot = base.lastIndexOf(".");
  const extension = !isFolder && dot > 0 && base.length - dot <= 8 ? base.slice(dot) : "";
  const suffixTail = isFolder ? "/" : "";

  const budget = maxLength - ELLIPSIS.length - suffixTail.length;
  const stem = extension ? base.slice(0, dot) : base;
  const keepEnd = Math.min(stem.length, Math.max(4, Math.floor((budget - extension.length) * 0.4)));
  const keepStart = Math.max(1, budget - extension.length - keepEnd);

  return `${stem.slice(0, keepStart)}${ELLIPSIS}${stem.slice(stem.length - keepEnd)}${extension}${suffixTail}`;
}

export function splitForMiddleTruncation(text: string, tailLength = 10): [string, string] {
  if (!text) return ["", ""];
  const isFolder = text.endsWith("/");
  const base = isFolder ? text.slice(0, -1) : text;
  const dot = base.lastIndexOf(".");
  const extensionLength = !isFolder && dot > 0 && base.length - dot <= 8 ? base.length - dot : 0;
  const tail = Math.min(base.length, extensionLength + tailLength);
  if (base.length <= tail + 4) return [text, ""];
  return [base.slice(0, base.length - tail), base.slice(base.length - tail) + (isFolder ? "/" : "")];
}
