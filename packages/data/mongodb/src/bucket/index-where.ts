import {IndexCondition, parseIndexPredicate} from "@spica-server/expression/src/index-predicate";

const OPERATORS: Record<string, string> = {
  "==": "$eq",
  ">": "$gt",
  ">=": "$gte",
  "<": "$lt",
  "<=": "$lte"
};

// MongoDB partial indexes reject $ne and $exists: false, and $exists: true also matches null.
const NON_NULL_TYPES = [
  "string",
  "number",
  "bool",
  "date",
  "objectId",
  "object",
  "array",
  "binData",
  "regex"
];

function filterOf({path, operator, value}: IndexCondition) {
  const condition = operator == "!=" ? {$type: NON_NULL_TYPES} : {[OPERATORS[operator]]: value};
  return {[path.join(".")]: condition};
}

export function partialFilterExpressionOf(where: string) {
  const filters = parseIndexPredicate(where).map(filterOf);
  return filters.length == 1 ? filters[0] : {$and: filters};
}
