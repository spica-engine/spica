type FieldSpec = {name: string; min: number; max: number};

type FieldMatcher = {any: boolean; matches: (value: number) => boolean};

export type CronValidation =
  | {valid: true; hasSeconds: boolean}
  | {valid: false; error: string};

const SECOND: FieldSpec = {name: "second", min: 0, max: 59};
const MINUTE: FieldSpec = {name: "minute", min: 0, max: 59};
const HOUR: FieldSpec = {name: "hour", min: 0, max: 23};
const DAY_OF_MONTH: FieldSpec = {name: "day of month", min: 1, max: 31};
const MONTH: FieldSpec = {name: "month", min: 1, max: 12};
const DAY_OF_WEEK: FieldSpec = {name: "day of week", min: 0, max: 6};

const FIVE_FIELDS = [MINUTE, HOUR, DAY_OF_MONTH, MONTH, DAY_OF_WEEK];
const SIX_FIELDS = [SECOND, ...FIVE_FIELDS];

function parseField(token: string, spec: FieldSpec): FieldMatcher | string {
  if (token === "*") return {any: true, matches: () => true};

  const step = /^\*\/(\d+)$/.exec(token);
  if (step) {
    const n = Number(step[1]);
    if (n < Math.max(1, spec.min) || n > spec.max) {
      return `Step "${token}" for ${spec.name} must be between ${Math.max(1, spec.min)} and ${spec.max}`;
    }
    return {any: false, matches: value => (value - spec.min) % n === 0};
  }

  if (/^\d+$/.test(token)) {
    const n = Number(token);
    if (n < spec.min || n > spec.max) {
      return `Value "${token}" for ${spec.name} must be between ${spec.min} and ${spec.max}`;
    }
    return {any: false, matches: value => value === n};
  }

  return `Unsupported ${spec.name} "${token}": use *, a number or */step`;
}

function parse(expression: string): {fields: FieldMatcher[]; hasSeconds: boolean} | string {
  const tokens = expression.trim().split(/\s+/).filter(Boolean);
  if (tokens.length !== 5 && tokens.length !== 6) {
    return `Expected 5 fields (minute hour day month weekday) or 6 with seconds, got ${tokens.length}`;
  }
  const specs = tokens.length === 6 ? SIX_FIELDS : FIVE_FIELDS;
  const fields: FieldMatcher[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const parsed = parseField(tokens[i], specs[i]);
    if (typeof parsed === "string") return parsed;
    fields.push(parsed);
  }
  if (tokens.length === 5) fields.unshift({any: false, matches: value => value === 0});
  return {fields, hasSeconds: tokens.length === 6};
}

export function validateCron(expression: string): CronValidation {
  if (!expression || !expression.trim()) return {valid: false, error: "Cron expression is required"};
  const parsed = parse(expression);
  if (typeof parsed === "string") return {valid: false, error: parsed};
  return {valid: true, hasSeconds: parsed.hasSeconds};
}

type LocalParts = {month: number; day: number; weekday: number; hour: number; minute: number};

const WEEKDAYS: Record<string, number> = {Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6};

function createPartsReader(timeZone: string | undefined): (time: number) => LocalParts {
  const format = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    month: "numeric",
    day: "numeric",
    weekday: "short",
    hour: "numeric",
    minute: "numeric"
  });
  return time => {
    const parts: Record<string, string> = {};
    for (const part of format.formatToParts(time)) parts[part.type] = part.value;
    return {
      month: Number(parts.month),
      day: Number(parts.day),
      weekday: WEEKDAYS[parts.weekday] ?? 0,
      hour: Number(parts.hour) % 24,
      minute: Number(parts.minute)
    };
  };
}

const MINUTE_MS = 60_000;
const SEARCH_LIMIT_MS = 366 * 24 * 60 * MINUTE_MS;

export function nextCronRuns(
  expression: string,
  options: {timeZone?: string; from?: Date; count?: number} = {}
): Date[] {
  const parsed = parse(expression);
  if (typeof parsed === "string") return [];

  let readParts: (time: number) => LocalParts;
  try {
    readParts = createPartsReader(options.timeZone || undefined);
  } catch {
    return [];
  }

  const [second, minute, hour, dayOfMonth, month, dayOfWeek] = parsed.fields;
  const count = options.count ?? 3;
  const from = options.from?.getTime() ?? Date.now();
  const end = from + SEARCH_LIMIT_MS;

  const dayMatches = (parts: LocalParts) => {
    if (dayOfMonth.any || dayOfWeek.any) {
      return dayOfMonth.matches(parts.day) && dayOfWeek.matches(parts.weekday);
    }
    return dayOfMonth.matches(parts.day) || dayOfWeek.matches(parts.weekday);
  };

  const runs: Date[] = [];
  let cursor = Math.floor(from / MINUTE_MS) * MINUTE_MS;

  while (cursor <= end && runs.length < count) {
    const parts = readParts(cursor);
    if (!month.matches(parts.month) || !dayMatches(parts) || !hour.matches(parts.hour)) {
      cursor += (60 - parts.minute) * MINUTE_MS;
      continue;
    }
    if (minute.matches(parts.minute)) {
      for (let s = 0; s < 60 && runs.length < count; s++) {
        const time = cursor + s * 1000;
        if (second.matches(s) && time > from) runs.push(new Date(time));
      }
    }
    cursor += MINUTE_MS;
  }

  return runs;
}

export function listTimeZones(): string[] {
  const intl = Intl as typeof Intl & {supportedValuesOf?: (key: string) => string[]};
  try {
    const zones = intl.supportedValuesOf?.("timeZone");
    if (zones && zones.length) return zones.includes("UTC") ? zones : ["UTC", ...zones];
  } catch {
    return ["UTC"];
  }
  return ["UTC"];
}
