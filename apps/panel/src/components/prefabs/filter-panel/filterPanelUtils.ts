import type { FilterConditionRow, FilterField, FilterFieldType } from './types';
import type { DataEngine } from '../../../store/api/statusApi';

import {DEFAULT_KEY_FIELD} from "../../../utils/recordKey";
import {caseInsensitivePattern} from "../../../utils/searchPattern";
export const OPERATORS_BY_TYPE: Record<FilterFieldType, { label: string; value: string }[]> = {
  string: [
    { label: 'contains', value: 'contains' },
    { label: 'equals', value: 'equals' },
    { label: 'not equals', value: 'not equals' },
    { label: 'starts with', value: 'starts with' },
    { label: 'ends with', value: 'ends with' },
    { label: 'is empty', value: 'is empty' },
    { label: 'is not empty', value: 'is not empty' },
  ],
  number: [
    { label: 'equals', value: 'equals' },
    { label: 'not equals', value: 'not equals' },
    { label: 'greater than', value: 'greater than' },
    { label: 'greater than or equal', value: 'greater than or equal' },
    { label: 'less than', value: 'less than' },
    { label: 'less than or equal', value: 'less than or equal' },
  ],
  // Values past 2^53 do not survive a JavaScript number, so a bigint is typed, kept and sent as digits.
  bigint: [
    { label: 'equals', value: 'equals' },
    { label: 'not equals', value: 'not equals' },
    { label: 'greater than', value: 'greater than' },
    { label: 'greater than or equal', value: 'greater than or equal' },
    { label: 'less than', value: 'less than' },
    { label: 'less than or equal', value: 'less than or equal' },
  ],
  date: [
    { label: 'equals', value: 'equals' },
    { label: 'before', value: 'before' },
    { label: 'after', value: 'after' },
    { label: 'on or before', value: 'on or before' },
    { label: 'on or after', value: 'on or after' },
    { label: 'is empty', value: 'is empty' },
    { label: 'is not empty', value: 'is not empty' },
  ],
  boolean: [
    { label: 'is', value: 'is' },
  ],
  enum: [
    { label: 'equals', value: 'equals' },
    { label: 'not equals', value: 'not equals' },
  ],
  // ObjectId is matched by exact hex; regex/range operators would break backend coercion.
  id: [
    { label: 'equals', value: 'equals' },
    { label: 'not equals', value: 'not equals' },
  ],
  // Relations store the related entry id(s); match against the raw hex the
  // backend coerces to ObjectId. Selecting entries yields a set, so `in` covers
  // both single (equals) and multi selection.
  relation: [
    { label: 'is any of', value: 'in' },
    { label: 'is none of', value: 'not in' },
    { label: 'is empty', value: 'is empty' },
    { label: 'is not empty', value: 'is not empty' },
  ],
  // Arrays of plain values. String lists also get a "contains" search over their items.
  array: [
    { label: 'has item', value: 'has item' },
    { label: 'has item containing', value: 'has item containing' },
    { label: 'has no item', value: 'has no item' },
    { label: 'is empty', value: 'is empty' },
    { label: 'is not empty', value: 'is not empty' },
  ],
  file: [
    { label: 'is empty', value: 'is empty' },
    { label: 'is not empty', value: 'is not empty' },
  ],
  location: [
    { label: 'within', value: 'within' },
    { label: 'is empty', value: 'is empty' },
    { label: 'is not empty', value: 'is not empty' },
  ],
  json: [
    { label: 'has key', value: 'has key' },
    { label: 'is empty', value: 'is empty' },
    { label: 'is not empty', value: 'is not empty' },
  ],
};

// Operators that only the MongoDB filter can express; the PostgreSQL expression
// language has no equivalent, so they are not offered there.
const MONGO_ONLY_OPERATORS = new Set(['has item', 'has item containing', 'has no item', 'within', 'has key']);

/** The operators the panel offers for a field, given its type and the data engine. */
export function operatorsFor(
  field: Pick<FilterField, 'type' | 'itemType'> | undefined,
  engine?: DataEngine
): { label: string; value: string }[] {
  if (!field) return OPERATORS_BY_TYPE.string;
  let operators = OPERATORS_BY_TYPE[field.type] ?? OPERATORS_BY_TYPE.string;
  if (field.type === 'array' && field.itemType !== 'string') {
    operators = operators.filter(op => op.value !== 'has item containing');
  }
  if (engine === 'postgresql') {
    operators = operators.filter(op => !MONGO_ONLY_OPERATORS.has(op.value));
  }
  return operators;
}

export const DEFAULT_OPERATOR: Record<FilterFieldType, string> = {
  string: 'contains',
  number: 'equals',
  bigint: 'equals',
  date: 'equals',
  boolean: 'is',
  enum: 'equals',
  id: 'equals',
  relation: 'in',
  array: 'has item',
  file: 'is not empty',
  location: 'within',
  json: 'has key',
};

/** The first operator offered for a field (the default may be unavailable on this engine). */
export function defaultOperatorFor(
  field: Pick<FilterField, 'type' | 'itemType'> | undefined,
  engine?: DataEngine
): string {
  const operators = operatorsFor(field, engine);
  const preferred = field ? DEFAULT_OPERATOR[field.type] : 'contains';
  return operators.some(op => op.value === preferred) ? preferred : operators[0]?.value ?? 'contains';
}

// ── Location ("within distance of") values ─────────────────────────────────
// Stored in the condition as "lat,lng,km" so it stays a plain string in the URL.

export type GeoCircle = { lat: number; lng: number; km: number };

export function parseGeoCircle(value: string): GeoCircle | null {
  const parts = value.split(',').map(part => part.trim());
  if (parts.length !== 3 || parts.some(part => part === '')) return null;
  const [lat, lng, km] = parts.map(Number);
  if (![lat, lng, km].every(Number.isFinite)) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180 || km <= 0) return null;
  return { lat, lng, km };
}

export const formatGeoCircle = ({ lat, lng, km }: Partial<Record<keyof GeoCircle, number | ''>>) =>
  [lat, lng, km].map(part => (part === undefined ? '' : String(part))).join(',');

const EARTH_RADIUS_KM = 6378.1;

const NO_VALUE_OPERATORS = new Set([
  'is empty',
  'is not empty',
]);

export function operatorNeedsValue(operator: string): boolean {
  return !NO_VALUE_OPERATORS.has(operator);
}

// A condition contributes to the applied filter (and gets a chip) only when it
// has a field and either a value or a no-value operator like "is empty".
export function isConditionActive(c: FilterConditionRow): boolean {
  if (!c.field) return false;
  if (!operatorNeedsValue(c.operator)) return true;
  if (c.operator === 'within') return parseGeoCircle(c.value) !== null;
  if (c.operator === 'has key') return isFieldPath(c.value.trim());
  return c.value.trim() !== '';
}

// Human-readable value for a condition chip/tag; resolves enum/boolean labels.
export function formatConditionValue(c: FilterConditionRow, field?: FilterField): string {
  if (!operatorNeedsValue(c.operator)) return '';
  if (field?.type === 'enum') {
    return field.enumOptions?.find(o => String(o.value) === c.value)?.label ?? c.value;
  }
  if (field?.type === 'boolean') {
    return c.value === 'true' ? 'True' : 'False';
  }
  if (field?.type === 'relation') {
    const count = parseRelationIds(c.value).length;
    return count === 1 ? '1 entry' : `${count} entries`;
  }
  if (c.operator === 'within') {
    const circle = parseGeoCircle(c.value);
    return circle ? `${circle.km} km of ${circle.lat}, ${circle.lng}` : c.value;
  }
  if (field?.type === 'array' && field.itemType === 'boolean') {
    return c.value === 'true' ? 'True' : 'False';
  }
  return c.value;
}


// Relation conditions serialize their selected entry ids as a comma-separated
// string in `condition.value`, so chips and repopulation stay plain strings.
export const parseRelationIds = (value: string): string[] =>
  value
    .split(',')
    .map(id => id.trim())
    .filter(Boolean);

/** An array condition's value as the item type stored in the list, or undefined when it doesn't parse. */
function arrayItemValue(field: FilterField, value: string): string | number | boolean | undefined {
  switch (field.itemType) {
    case 'number': {
      const n = Number(value);
      return value.trim() === '' || isNaN(n) ? undefined : n;
    }
    case 'boolean':
      return value === 'true';
    default:
      return value;
  }
}

function buildMongoCondition(
  condition: FilterConditionRow,
  field: FilterField
): Record<string, any> | null {
  const { field: fieldKey, operator, value } = condition;

  switch (operator) {
    case 'contains':
      return { [fieldKey]: { $regex: caseInsensitivePattern(value), $options: 'i' } };

    case 'equals': {
      if (field.type === 'number') {
        const n = Number(value);
        if (isNaN(n)) return null;
        return { [fieldKey]: { $eq: n } };
      }
      if (field.type === 'enum') {
        const opt = field.enumOptions?.find(o => String(o.value) === value);
        const coerced = opt != null && typeof opt.value === 'number' ? Number(value) : value;
        return { [fieldKey]: { $eq: coerced } };
      }
      return { [fieldKey]: { $eq: value } };
    }

    case 'not equals': {
      if (field.type === 'number') {
        const n = Number(value);
        if (isNaN(n)) return null;
        return { [fieldKey]: { $ne: n } };
      }
      if (field.type === 'enum') {
        const opt = field.enumOptions?.find(o => String(o.value) === value);
        const coerced = opt != null && typeof opt.value === 'number' ? Number(value) : value;
        return { [fieldKey]: { $ne: coerced } };
      }
      return { [fieldKey]: { $ne: value } };
    }

    case 'starts with':
      return { [fieldKey]: { $regex: `^${caseInsensitivePattern(value)}`, $options: 'i' } };

    case 'ends with':
      return { [fieldKey]: { $regex: `${caseInsensitivePattern(value)}$`, $options: 'i' } };

    case 'is empty':
      // A list is empty when it has no first item (this also covers a missing field).
      if (field.type === 'array') return { [`${fieldKey}.0`]: { $exists: false } };
      if (field.type === 'json') return { [fieldKey]: { $in: [null, '', {}] } };
      return { [fieldKey]: { $in: [null, ''] } };

    case 'is not empty':
      if (field.type === 'array') return { [`${fieldKey}.0`]: { $exists: true } };
      if (field.type === 'json') return { [fieldKey]: { $nin: [null, '', {}] } };
      return { [fieldKey]: { $nin: [null, ''] } };

    // A query value against an array field matches when any item matches.
    case 'has item': {
      const item = arrayItemValue(field, value);
      return item === undefined ? null : { [fieldKey]: item };
    }

    case 'has no item': {
      const item = arrayItemValue(field, value);
      return item === undefined ? null : { [fieldKey]: { $ne: item } };
    }

    case 'has item containing':
      return { [fieldKey]: { $regex: caseInsensitivePattern(value), $options: 'i' } };

    case 'within': {
      const circle = parseGeoCircle(value);
      if (!circle) return null;
      // $centerSphere takes [lng, lat] (GeoJSON order) and a radius in radians.
      return {
        [fieldKey]: { $geoWithin: { $centerSphere: [[circle.lng, circle.lat], circle.km / EARTH_RADIUS_KM] } }
      };
    }

    case 'has key': {
      const key = value.trim();
      if (!isFieldPath(key)) return null;
      return { [`${fieldKey}.${key}`]: { $exists: true } };
    }

    case 'greater than': {
      const n = Number(value);
      if (isNaN(n)) return null;
      return { [fieldKey]: { $gt: n } };
    }

    case 'greater than or equal': {
      const n = Number(value);
      if (isNaN(n)) return null;
      return { [fieldKey]: { $gte: n } };
    }

    case 'less than': {
      const n = Number(value);
      if (isNaN(n)) return null;
      return { [fieldKey]: { $lt: n } };
    }

    case 'less than or equal': {
      const n = Number(value);
      if (isNaN(n)) return null;
      return { [fieldKey]: { $lte: n } };
    }

    case 'before':
      return { [fieldKey]: { $lt: value } };

    case 'after':
      return { [fieldKey]: { $gt: value } };

    case 'on or before':
      return { [fieldKey]: { $lte: value } };

    case 'on or after':
      return { [fieldKey]: { $gte: value } };

    case 'is':
      return { [fieldKey]: { $eq: value === 'true' } };

    case 'in': {
      const ids = parseRelationIds(value);
      if (!ids.length) return null;
      return { [fieldKey]: { $in: ids } };
    }

    case 'not in': {
      const ids = parseRelationIds(value);
      if (!ids.length) return null;
      return { [fieldKey]: { $nin: ids } };
    }

    default:
      return null;
  }
}

export function conditionsToMongoFilter(
  conditions: FilterConditionRow[],
  fields: FilterField[]
): Record<string, any> | null {
  if (!conditions.length) return null;

  const fieldMap = new Map(fields.map(f => [f.key, f]));

  const validConditions = conditions.filter(isConditionActive);

  const builtConditions = validConditions
    .map(c => {
      const field = fieldMap.get(c.field);
      if (!field) return null;
      return buildMongoCondition(c, field);
    })
    .filter((obj): obj is Record<string, any> => obj !== null);

  if (!builtConditions.length) return null;
  if (builtConditions.length === 1) return builtConditions[0];

  const ops = validConditions.slice(1).map(c => c.logicalOp);
  const allAnd = ops.every(op => op === 'AND');
  const allOr = ops.every(op => op === 'OR');

  if (allAnd) return { $and: builtConditions };
  if (allOr) return { $or: builtConditions };

  const andParts: Record<string, any>[] = [builtConditions[0]];
  const orParts: Record<string, any>[] = [];

  ops.forEach((op, i) => {
    if (op === 'AND') andParts.push(builtConditions[i + 1]);
    else orParts.push(builtConditions[i + 1]);
  });

  const parts: Record<string, any>[] = [];
  if (andParts.length > 1) parts.push({ $and: andParts });
  else parts.push(andParts[0]);
  if (orParts.length > 1) parts.push({ $or: orParts });
  else if (orParts.length === 1) parts.push(orParts[0]);

  return parts.length === 1 ? parts[0] : { $and: parts };
}


const FIELD_PATH = /^[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*)*$/;

export const isFieldPath = (key: string) => FIELD_PATH.test(key);

const quoted = (value: string) => JSON.stringify(value);

const pattern = (value: string) => quoted(caseInsensitivePattern(value));

function expressionFor(condition: FilterConditionRow, field: FilterField): string | null {
  const { field: key, operator, value } = condition;
  if (!FIELD_PATH.test(key)) return null;
  const path = `document.${key}`;

  const number = (): number | null => {
    const n = Number(value);
    return isNaN(n) ? null : n;
  };
  const digits = (): string | null => (/^-?\d+$/.test(value.trim()) ? quoted(value.trim()) : null);
  const literal = (): string | null => {
    if (field.type === 'bigint') return digits();
    if (field.type === 'number') {
      const n = number();
      return n === null ? null : String(n);
    }
    if (field.type === 'enum') {
      const option = field.enumOptions?.find(o => String(o.value) === value);
      return option != null && typeof option.value === 'number' ? String(Number(value)) : quoted(value);
    }
    return quoted(value);
  };
  const compare = (symbol: string, operand: string | null) =>
    operand === null ? null : `${path} ${symbol} ${operand}`;
  const ordered = (symbol: string) => {
    if (field.type === 'bigint') return compare(symbol, digits());
    const n = number();
    return n === null ? null : `${path} ${symbol} ${n}`;
  };
  const ids = () => {
    const list = parseRelationIds(value);
    return list.length ? `[${list.map(quoted).join(', ')}]` : null;
  };

  switch (operator) {
    case 'contains':
      return `regex(${path}, ${pattern(value)}, "i")`;
    case 'starts with':
      return `regex(${path}, ${quoted(`^${caseInsensitivePattern(value)}`)}, "i")`;
    case 'ends with':
      return `regex(${path}, ${quoted(`${caseInsensitivePattern(value)}$`)}, "i")`;
    case 'equals':
      return compare('==', literal());
    case 'not equals':
      return compare('!=', literal());
    case 'is empty':
      return field.type === 'string' ? `(!(has(${path})) || ${path} == "")` : `!(has(${path}))`;
    case 'is not empty':
      return field.type === 'string' ? `(has(${path}) && ${path} != "")` : `has(${path})`;
    case 'greater than':
      return ordered('>');
    case 'greater than or equal':
      return ordered('>=');
    case 'less than':
      return ordered('<');
    case 'less than or equal':
      return ordered('<=');
    case 'before':
      return `${path} < ${quoted(value)}`;
    case 'after':
      return `${path} > ${quoted(value)}`;
    case 'on or before':
      return `${path} <= ${quoted(value)}`;
    case 'on or after':
      return `${path} >= ${quoted(value)}`;
    case 'is':
      return `${path} == ${value === 'true'}`;
    case 'in': {
      const list = ids();
      return list && `${path} in ${list}`;
    }
    case 'not in': {
      const list = ids();
      return list && `!(${path} in ${list})`;
    }
    default:
      return null;
  }
}

export function conditionsToExpression(
  conditions: FilterConditionRow[],
  fields: FilterField[]
): string | null {
  const fieldMap = new Map(fields.map(f => [f.key, f]));
  const active = conditions.filter(isConditionActive);

  const built: { logicalOp: 'AND' | 'OR'; expression: string }[] = [];
  for (const condition of active) {
    const field = fieldMap.get(condition.field);
    const expression = field && expressionFor(condition, field);
    if (expression) built.push({ logicalOp: condition.logicalOp, expression: `(${expression})` });
  }
  if (!built.length) return null;
  if (built.length === 1) return built[0].expression;

  const ops = built.slice(1).map(c => c.logicalOp);
  const join = (parts: string[], symbol: string) =>
    parts.length > 1 ? `(${parts.join(` ${symbol} `)})` : parts[0];

  if (ops.every(op => op === 'AND')) return join(built.map(c => c.expression), '&&');
  if (ops.every(op => op === 'OR')) return join(built.map(c => c.expression), '||');

  const andParts = [built[0].expression];
  const orParts: string[] = [];
  built.slice(1).forEach(c => (c.logicalOp === 'AND' ? andParts : orParts).push(c.expression));

  const groups = [join(andParts, '&&'), ...(orParts.length ? [join(orParts, '||')] : [])];
  return join(groups, '&&');
}

export function filterForEngine(
  engine: DataEngine | undefined,
  conditions: FilterConditionRow[],
  fields: FilterField[]
): Record<string, any> | string | null {
  return engine === 'postgresql'
    ? conditionsToExpression(conditions, fields)
    : conditionsToMongoFilter(conditions, fields);
}

function matchesStringCondition(item: Record<string, any>, { field, operator, value }: FilterConditionRow): boolean {
  const actual = String(item[field] ?? '');
  const actualLower = actual.toLowerCase();
  const wanted = value.toLowerCase();
  switch (operator) {
    case 'contains':
      return actualLower.includes(wanted);
    case 'starts with':
      return actualLower.startsWith(wanted);
    case 'ends with':
      return actualLower.endsWith(wanted);
    case 'equals':
      return actual === value;
    case 'not equals':
      return actual !== value;
    case 'is empty':
      return actual === '';
    case 'is not empty':
      return actual !== '';
    default:
      return true;
  }
}

export function matchesConditions(
  item: Record<string, any>,
  conditions: FilterConditionRow[],
  fields: FilterField[]
): boolean {
  const known = new Set(fields.map(f => f.key));
  const active = conditions.filter(c => isConditionActive(c) && known.has(c.field));
  if (!active.length) return true;

  const results = active.map(c => ({ logicalOp: c.logicalOp, matches: matchesStringCondition(item, c) }));
  const ops = results.slice(1).map(r => r.logicalOp);
  if (ops.every(op => op === 'AND')) return results.every(r => r.matches);
  if (ops.every(op => op === 'OR')) return results.some(r => r.matches);

  const andParts = [results[0].matches];
  const orParts: boolean[] = [];
  results.slice(1).forEach(r => (r.logicalOp === 'AND' ? andParts : orParts).push(r.matches));
  return andParts.every(Boolean) && (orParts.length === 0 || orParts.some(Boolean));
}

export function combineFilters<T extends Record<string, any> | string>(
  filters: (T | null | undefined)[]
): T | undefined {
  const present = filters.filter((filter): filter is T => Boolean(filter));
  if (present.length < 2) return present[0];
  if (typeof present[0] === 'string') {
    return present.map(filter => `(${filter})`).join(' && ') as T;
  }
  return { $and: present } as unknown as T;
}

// ── URL serialization ──────────────────────────────────────────────────────
// Filter state lives in the `?filter=` query param so it is shareable and
// deep-linkable. Only the semantic fields are serialized (not the transient row
// `id`, which is regenerated on parse purely as a React key).

type SerializedCondition = Pick<FilterConditionRow, 'field' | 'operator' | 'value' | 'logicalOp'>;

export function encodeFilterConditions(conditions: FilterConditionRow[]): string {
  const minimal: SerializedCondition[] = conditions
    .filter(isConditionActive)
    .map(({field, operator, value, logicalOp}) => ({field, operator, value, logicalOp}));
  return JSON.stringify(minimal);
}

export function decodeFilterConditions(param: string | null): FilterConditionRow[] {
  if (!param) return [];
  try {
    const parsed = JSON.parse(param);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(c => c && typeof c.field === 'string' && c.field)
      .map(c => ({
        id: crypto.randomUUID(),
        logicalOp: c.logicalOp === 'OR' ? 'OR' : 'AND',
        field: String(c.field),
        operator: typeof c.operator === 'string' ? c.operator : 'contains',
        value: typeof c.value === 'string' ? c.value : ''
      })) as FilterConditionRow[];
  } catch {
    return [];
  }
}

// The param value that pins a bucket's list to a single document by id — the
// target of a relation click, expressed as an ordinary `<key field> equals` condition so
// it renders as a removable filter chip like any other.
export function encodeIdFilterConditions(documentId: string, keyField: string = DEFAULT_KEY_FIELD): string {
  return JSON.stringify([
    {field: keyField, operator: 'equals', value: documentId, logicalOp: 'AND'} as SerializedCondition
  ]);
}
