import {Keyword} from "@spica-server/interface-core";
import {IndexPredicateError} from "@spica-server/expression/src/index-predicate";
import {partialFilterExpressionOf} from "../bucket/index-where.js";

export function indexWhereProblems(bucket: {
  indexes?: {definition?: Record<string, unknown>; options?: Record<string, unknown>}[];
}): string[] {
  const problems: string[] = [];
  for (const index of Array.isArray(bucket.indexes) ? bucket.indexes : []) {
    const {where, partialFilterExpression} = index?.options ?? {};
    if (where === undefined) {
      continue;
    }
    const label = JSON.stringify(index.definition ?? {});
    if (typeof where != "string") {
      problems.push(`Index ${label} has a "where" that is not a string.`);
    } else if (partialFilterExpression !== undefined) {
      problems.push(`Index ${label} cannot set both "where" and "partialFilterExpression".`);
    } else {
      try {
        partialFilterExpressionOf(where);
      } catch (error) {
        if (!(error instanceof IndexPredicateError)) {
          throw error;
        }
        problems.push(`Index ${label}: ${error.message}`);
      }
    }
  }
  return problems;
}

export const indexWhereKeyword: Keyword = {
  keyword: "bucketIndexWhere",
  type: "object",
  schemaType: "boolean",
  errors: true,
  validate: function validate(schema: boolean, data: any) {
    if (!schema) {
      return true;
    }
    const problems = indexWhereProblems(data);
    (validate as any).errors = problems.map(message => ({
      keyword: "bucketIndexWhere",
      message,
      params: {}
    }));
    return problems.length == 0;
  }
};
