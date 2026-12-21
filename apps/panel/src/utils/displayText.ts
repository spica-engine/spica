const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " "
};

const ISO_DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?$/;
const HTML_TAG = /<([a-z][a-z0-9]*)\b[^>]*>/i;

export function richTextToPlain(html: unknown): string {
  if (typeof html !== "string") return "";
  return html
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<\/(p|div|li|h[1-6]|blockquote|tr)>/gi, " ")
    .replace(/<[^>]*>/g, "")
    .replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (match, entity: string) => {
      if (entity[0] === "#") {
        const code =
          entity[1].toLowerCase() === "x" ? parseInt(entity.slice(2), 16) : parseInt(entity.slice(1), 10);
        return Number.isFinite(code) ? String.fromCodePoint(code) : match;
      }
      return ENTITIES[entity.toLowerCase()] ?? match;
    })
    .replace(/\s+/g, " ")
    .trim();
}

/** Local date and time as "YYYY-MM-DD HH:mm", the format the table's date cells use. */
export function formatDateTime(value: Date | string): string {
  const date = value instanceof Date ? value : new Date(value);
  if (isNaN(date.getTime())) return String(value);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`;
}

export const isIsoDateTime = (text: string) => ISO_DATE_TIME.test(text);

/**
 * One-line text for a stored string in a summary: ISO timestamps become a local date and
 * time, rich-text HTML becomes its plain text, and line breaks are marked with ⏎.
 */
export function displayString(text: string): string {
  if (isIsoDateTime(text)) return formatDateTime(text);
  if (HTML_TAG.test(text)) return richTextToPlain(text);
  return text.replace(/\s*[\r\n]+\s*/g, " ⏎ ").trim();
}
