import {createHash} from "node:crypto";
import {Bucket} from "@spica-server/interface-bucket";
import {quote} from "@spica-server/data-postgresql-orm";
import {SYSTEM_COLUMNS} from "../../schema/naming.js";
import {ENCRYPTED_HASH} from "../../schema/metadata/property.js";
import {BucketMetadata, ColumnMetadata} from "../../schema/metadata/types.js";
import {InvalidRuleError, UnsupportedRuleError} from "./errors.js";
import {Column, Property} from "./operands.js";
import {LocaleScope, translatedValueSql} from "./translated.js";

export interface Related {
  bucket: Bucket;
  metadata: BucketMetadata;
}

export type RelatedBuckets = (bucketId: string) => Related | undefined;

export interface RuleScope {
  bucket: Bucket;
  metadata: BucketMetadata;
  auth: unknown;
  hashSecret?: string;
  table?: string;
  now?: () => number;
  related?: RelatedBuckets;
  locale?: LocaleScope;
}

export interface FieldResolver {
  locate(path: string[], joins: Joins): Column | ArrayField;
}

export interface RuleContext {
  auth: unknown;
  forbidAuth?: boolean;
  hashSecret?: string;
  now?: () => number;
  fields: FieldResolver;
}

export interface ArrayField {
  kind: "array";
  name: string;
  table: string;
  element: ColumnMetadata;
  property?: Property;
  parent: string;
  via?: Hop[];
}

interface Hop {
  table: string;
  key: string;
  source: string;
}

interface Frame extends Related {
  alias: string;
  trail: string[];
}

export function relationAlias(trail: string[]) {
  return `_r${createHash("sha256").update(trail.join("\0")).digest("hex").slice(0, 12)}`;
}

export class Joins {
  private readonly entries: {alias: string; sql: string}[] = [];

  add(alias: string, sql: string) {
    if (!this.entries.some(entry => entry.alias == alias)) {
      this.entries.push({alias, sql});
    }
  }

  // A join that folding made unnecessary is left out, together with the joins only it relied on.
  usedBy(sql: string): string[] {
    const kept = new Set<string>();
    let changed = true;
    while (changed) {
      changed = false;
      for (const {alias} of this.entries) {
        const reference = quote(alias);
        const used =
          !kept.has(alias) &&
          (sql.includes(reference) ||
            this.entries.some(other => kept.has(other.alias) && other.sql.includes(reference)));
        if (used) {
          kept.add(alias);
          changed = true;
        }
      }
    }
    return this.entries.filter(({alias}) => kept.has(alias)).map(({sql: join}) => join);
  }
}

function propertyIn(bucket: Bucket, path: string[]): Property | undefined {
  let properties = bucket.properties as Record<string, Property> | undefined;
  for (const [index, segment] of path.entries()) {
    const property = properties?.[segment];
    if (!property || index == path.length - 1) {
      return property;
    }
    if (property.type != "object") {
      return undefined;
    }
    properties = property.properties as typeof properties;
  }
  return undefined;
}

function leaf(
  frame: Frame,
  path: string[],
  property: Property,
  name: string,
  locale?: LocaleScope
): Column | ArrayField {
  const column = frame.metadata.columnOf(
    property.type == "encrypted" ? [...path, ENCRYPTED_HASH] : path
  );
  if (!column) {
    throw new UnsupportedRuleError(`"${name}" cannot be used in a rule on PostgreSQL.`);
  }

  const {main, children, primaryKey} = frame.metadata;
  if (column.table == main.name) {
    return {
      kind: "column",
      sql: `${quote(frame.alias)}.${quote(column.name)}`,
      type: column.type,
      property
    };
  }

  const child = children.find(candidate => candidate.name == column.table);
  if (child?.keyColumns.includes(SYSTEM_COLUMNS.locale) && locale && path.length == 1) {
    return {
      kind: "column",
      sql: translatedValueSql(child, `${quote(frame.alias)}.${quote(primaryKey.column)}`, locale),
      type: column.type,
      property
    };
  }
  if (!child || child.keyColumns.includes(SYSTEM_COLUMNS.locale) || column.type == "point") {
    throw new UnsupportedRuleError(`"${name}" cannot be used in a rule on PostgreSQL.`);
  }
  return {
    kind: "array",
    name,
    table: child.name,
    element: column,
    parent: `${quote(frame.alias)}.${quote(primaryKey.column)}`
  };
}

function relatedOf(property: Property, scope: RuleScope): Related {
  const id = (property as unknown as {bucketId: string}).bucketId;
  const related = scope.related?.(id);
  if (!related) {
    throw new UnsupportedRuleError(`The related bucket "${id}" is not available to the rule.`);
  }
  return related;
}

function throughOneToMany(
  frame: Frame,
  path: string[],
  property: Property,
  rest: string[],
  name: string,
  scope: RuleScope
): ArrayField {
  const list = leaf(frame, path, property, name);
  if (list.kind != "array") {
    throw new UnsupportedRuleError(`"${name}" cannot be used in a rule on PostgreSQL.`);
  }
  let target = relatedOf(property, scope);
  if (rest.length == 1 && rest[0] == target.metadata.primaryKey.field) {
    return list;
  }

  const via: Hop[] = [];
  let source: string = SYSTEM_COLUMNS.target;
  let local: string[] = [];
  for (const [index, segment] of rest.entries()) {
    local = [...local, segment];
    const value = propertyIn(target.bucket, local);
    if (!value) {
      throw new InvalidRuleError(`"${name}" is not a property of the bucket.`);
    }
    const isLast = index == rest.length - 1;

    if (value.type == "relation") {
      const column = target.metadata.columnOf(local);
      const {main, primaryKey, children} = target.metadata;
      const oneToMany = (value as {relationType?: string}).relationType == "onetomany";
      const link = oneToMany ? children.find(child => child.name == column?.table) : undefined;
      const stored = oneToMany ? !!link : column?.table == main.name;
      if (isLast || !column || !stored) {
        throw new UnsupportedRuleError(
          `"${name}" has to name a field of the related bucket, not a relation of it, on PostgreSQL.`
        );
      }
      via.push({table: main.name, key: primaryKey.column, source});
      if (link) {
        via.push({table: link.name, key: SYSTEM_COLUMNS.parent, source: primaryKey.column});
        source = SYSTEM_COLUMNS.target;
      } else {
        source = column.name;
      }
      target = relatedOf(value, scope);
      local = [];
      continue;
    }

    if (value.type == "object") {
      if (isLast) {
        throw new UnsupportedRuleError(`"${name}" cannot be used in a rule on PostgreSQL.`);
      }
      continue;
    }
    if (!isLast) {
      throw new InvalidRuleError(`"${name}" is not a property of the bucket.`);
    }

    const element = target.metadata.columnOf(
      value.type == "encrypted" ? [...local, ENCRYPTED_HASH] : local
    );
    if (!element || element.table != target.metadata.main.name) {
      throw new UnsupportedRuleError(`"${name}" cannot be used in a rule on PostgreSQL.`);
    }
    via.push({table: target.metadata.main.name, key: target.metadata.primaryKey.column, source});
    return {...list, element, property: value, via};
  }
  throw new InvalidRuleError(`"${name}" is not a property of the bucket.`);
}

export function locate(path: string[], scope: RuleScope, joins: Joins): Column | ArrayField {
  const name = path.join(".");
  let frame: Frame = {
    bucket: scope.bucket,
    metadata: scope.metadata,
    alias: scope.table ?? scope.metadata.main.name,
    trail: []
  };
  let local: string[] = [];

  for (const [index, segment] of path.entries()) {
    local = [...local, segment];
    const property = propertyIn(frame.bucket, local);
    if (!property) {
      throw new InvalidRuleError(`"${name}" is not a property of the bucket.`);
    }
    const rest = path.slice(index + 1);
    if (!rest.length) {
      return leaf(frame, local, property, name, scope.locale);
    }
    if (property.type != "relation") {
      continue;
    }

    if ((property as {relationType?: string}).relationType == "onetomany") {
      return throughOneToMany(frame, local, property, rest, name, scope);
    }

    const target = relatedOf(property, scope);
    const key = leaf(frame, local, property, name);
    if (key.kind != "column") {
      throw new UnsupportedRuleError(`"${name}" cannot be used in a rule on PostgreSQL.`);
    }
    if (rest.length == 1 && rest[0] == target.metadata.primaryKey.field) {
      return {...key, property: propertyIn(target.bucket, rest)!};
    }

    const trail = [...frame.trail, ...local];
    const alias = relationAlias(trail);
    joins.add(
      alias,
      `LEFT JOIN ${quote(target.metadata.main.name)} AS ${quote(alias)} ON ${quote(alias)}.${quote(target.metadata.primaryKey.column)} = ${key.sql}`
    );
    frame = {...target, alias, trail};
    local = [];
  }
  throw new InvalidRuleError(`"${name}" is not a property of the bucket.`);
}

export class BucketFieldResolver implements FieldResolver {
  constructor(private readonly scope: RuleScope) {}

  locate(path: string[], joins: Joins) {
    return locate(path, this.scope, joins);
  }
}

export const contextOf = (scope: RuleScope): RuleContext => ({
  auth: scope.auth,
  hashSecret: scope.hashSecret,
  now: scope.now,
  fields: new BucketFieldResolver(scope)
});

export function resolveField(path: string[], fields: FieldResolver, joins: Joins): Column {
  const field = fields.locate(path, joins);
  if (field.kind == "array") {
    throw new UnsupportedRuleError(
      `"${field.name}" is a list. Use has, length, some, every or equal on it.`
    );
  }
  return field;
}

const hopAlias = (alias: string, index: number) =>
  index == 0 ? `${alias}_t` : `${alias}_t${index + 1}`;

export function childRows(field: ArrayField, alias: string) {
  const row = quote(alias);
  const joined = (field.via ?? [])
    .map((hop, index) => {
      const previous = index == 0 ? row : quote(hopAlias(alias, index - 1));
      const current = quote(hopAlias(alias, index));
      return ` JOIN ${quote(hop.table)} AS ${current} ON ${current}.${quote(hop.key)} = ${previous}.${quote(hop.source)}`;
    })
    .join("");
  return `FROM ${quote(field.table)} AS ${row}${joined} WHERE ${row}.${quote(SYSTEM_COLUMNS.parent)} = ${field.parent}`;
}

export function elementColumn(field: ArrayField, alias: string) {
  const last = field.via?.length ? hopAlias(alias, field.via.length - 1) : alias;
  return `${quote(last)}.${quote(field.element.name)}`;
}
