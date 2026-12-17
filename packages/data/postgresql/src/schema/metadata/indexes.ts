import * as crypto from "crypto";
import {Bucket} from "@spica-server/interface-bucket";
import {
  IndexPredicateError,
  parseIndexPredicate
} from "@spica-server/expression/src/index-predicate";
import {BucketSchemaError, constraintName} from "../naming.js";
import {
  ColumnMetadata,
  ColumnType,
  IndexCondition,
  IndexDefinition,
  IndexMetadata,
  TableMetadata
} from "./types.js";

type ColumnLookup = (path: string[]) => ColumnMetadata | undefined;

interface IndexedColumn {
  table: string;
  name: string;
  order: "asc" | "desc";
}

interface DescribedIndex {
  metadata?: IndexMetadata;
  problems: string[];
}

function indexedColumns(columnOf: ColumnLookup, index: IndexDefinition) {
  const label = JSON.stringify(index.definition);
  const columns: IndexedColumn[] = [];
  const problems: string[] = [];

  for (const [field, direction] of Object.entries(index.definition)) {
    const column = columnOf(field.split("."));
    if (!column) {
      problems.push(`Index ${label} refers to "${field}", which has no column.`);
    } else {
      columns.push({
        table: column.table,
        name: column.name,
        order: direction == -1 ? "desc" : "asc"
      });
    }
  }

  if (new Set(columns.map(column => column.table)).size > 1) {
    problems.push(`Index ${label} spans more than one table, which PostgreSQL cannot index.`);
  }
  return {columns, problems};
}

const NUMERIC_TYPES: ColumnType[] = ["integer", "bigint", "double precision"];
const TEXT_TYPES: ColumnType[] = ["text", "uuid", "timestamptz"];

const matchesColumn = (type: ColumnType, value: IndexCondition["value"]) =>
  typeof value == "number"
    ? NUMERIC_TYPES.includes(type)
    : typeof value == "string"
      ? TEXT_TYPES.includes(type)
      : typeof value == "boolean"
        ? type == "boolean"
        : type != "jsonb" && type != "point";

function conditionsOf(columnOf: ColumnLookup, where: string, table: string) {
  const label = JSON.stringify(where);
  const conditions: IndexCondition[] = [];
  const problems: string[] = [];
  try {
    for (const {path, operator, value} of parseIndexPredicate(where)) {
      const column = columnOf(path);
      if (!column) {
        problems.push(
          `Index condition ${label} refers to "${path.join(".")}", which has no column.`
        );
      } else if (column.table != table) {
        problems.push(
          `Index condition ${label} refers to "${path.join(".")}", which is stored in another table than the indexed properties.`
        );
      } else if (!matchesColumn(column.type, value)) {
        problems.push(
          `Index condition ${label} compares "${path.join(".")}", a ${column.type} column, with ${JSON.stringify(value)}.`
        );
      } else {
        conditions.push({column: column.name, operator, value});
      }
    }
  } catch (error) {
    if (!(error instanceof IndexPredicateError)) {
      throw error;
    }
    problems.push(error.message);
  }
  return {conditions, problems};
}

const conditionHash = (conditions: IndexCondition[]) =>
  crypto.createHash("sha256").update(JSON.stringify(conditions)).digest("hex").slice(0, 8);

const indexName = (
  table: string,
  columns: IndexedColumn[],
  unique: boolean,
  conditions: IndexCondition[]
) =>
  constraintName(
    table,
    [
      ...columns.map(column => (column.order == "desc" ? `${column.name}_desc` : column.name)),
      ...(conditions.length ? [`w${conditionHash(conditions)}`] : [])
    ],
    unique ? "uq" : "ix"
  );

export function describeIndex(columnOf: ColumnLookup, index: IndexDefinition): DescribedIndex {
  const {columns, problems} = indexedColumns(columnOf, index);
  const where = index.options?.where;
  const method = Object.values(index.definition).includes("2dsphere") ? "gist" : "btree";

  if (where !== undefined && method == "gist") {
    problems.push(
      `Index ${JSON.stringify(index.definition)} cannot have a condition because it is a 2dsphere index.`
    );
  }
  if (problems.length) {
    return {problems};
  }

  const [{table}] = columns;
  const unique = Boolean(index.options?.unique);
  const condition =
    where === undefined ? {conditions: [], problems: []} : conditionsOf(columnOf, where, table);
  if (condition.problems.length) {
    return {problems: condition.problems};
  }
  return {
    metadata: {
      table,
      name: indexName(table, columns, unique, condition.conditions),
      method,
      unique,
      columns: columns.map(({name, order}) => ({name, order})),
      ...(condition.conditions.length && {where: condition.conditions})
    },
    problems
  };
}

export function attachIndexes(tables: TableMetadata[], bucket: Bucket, columnOf: ColumnLookup) {
  const problems: string[] = [];
  for (const index of bucket.indexes ?? []) {
    const described = describeIndex(columnOf, index);
    problems.push(...described.problems);
    if (described.metadata) {
      tables.find(table => table.name == described.metadata.table).indexes.push(described.metadata);
    }
  }
  if (problems.length) {
    throw new BucketSchemaError(problems);
  }
}

export function indexOf(columnOf: ColumnLookup, index: IndexDefinition): IndexMetadata {
  const {metadata, problems} = describeIndex(columnOf, index);
  if (!metadata) {
    throw new BucketSchemaError(problems);
  }
  return metadata;
}
