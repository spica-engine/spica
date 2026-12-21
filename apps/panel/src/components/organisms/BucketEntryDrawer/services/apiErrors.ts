import type {ValidationErrors} from "./BucketEntryValidator";

export function describeApiError(error: unknown, fallback: string): string {
  if (!error) return fallback;
  if (typeof error === "string") return error;
  const err = error as {data?: unknown; message?: unknown; error?: unknown};
  if (typeof err.data === "string" && err.data) return err.data;
  const data = err.data as {message?: unknown; error?: unknown} | undefined;
  const message = data?.message ?? err.message;
  if (Array.isArray(message)) return message.join(", ");
  if (typeof message === "string" && message) return message;
  if (typeof data?.error === "string" && data.error) return data.error;
  return fallback;
}

const PATH_MESSAGE = /^\s*(?:data)?([./][\w$./[\]-]+?)\s+(must .+|should .+|is .+)$/;

export function fieldErrorsFromMessage(message: string, fieldKeys: string[]): ValidationErrors {
  const errors: ValidationErrors = {};
  for (const part of message.split(/,\s+(?=[./])/)) {
    const match = part.match(PATH_MESSAGE);
    if (!match) continue;
    const segments = match[1]
      .replace(/\[(\d+)\]/g, ".$1")
      .split(/[./]/)
      .filter(Boolean);
    if (!segments.length || !fieldKeys.includes(segments[0])) continue;

    const text = match[2];
    let cursor: ValidationErrors = errors;
    for (let i = 0; i < segments.length; i++) {
      const segment = segments[i];
      const isLast = i === segments.length - 1 || /^\d+$/.test(segments[i + 1]);
      if (isLast) {
        if (cursor[segment] === undefined) cursor[segment] = text;
        break;
      }
      if (typeof cursor[segment] !== "object") cursor[segment] = {};
      cursor = cursor[segment] as ValidationErrors;
    }
  }
  return errors;
}
