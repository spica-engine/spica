import {parser} from "./parser.js";

export type IndexConditionOperator = "==" | "!=" | ">" | ">=" | "<" | "<=";

export interface IndexCondition {
  path: string[];
  operator: IndexConditionOperator;
  value: string | number | boolean | null;
}

export class IndexPredicateError extends Error {}

const COMPARISONS = new Set<string>(["==", "!=", ">", ">=", "<", "<="]);
const LITERAL_TYPES = new Set(["string", "int", "double", "bool", "null"]);

function pathOf(node: any): string[] | undefined {
  if (node.kind == "identifier") {
    return [node.name];
  }
  if (node.kind == "operator" && node.type == "select" && node.right?.kind == "identifier") {
    const parent = pathOf(node.left);
    return parent && [...parent, node.right.name];
  }
  return undefined;
}

function fieldPath(node: any): string[] | undefined {
  const path = pathOf(node);
  return path && path[0] == "document" ? path.slice(1) : path;
}

function condition(node: any, expression: string): IndexCondition {
  const unsupported = () =>
    new IndexPredicateError(
      `"${expression}" is not a supported index condition. Join comparisons of a property with a literal using &&.`
    );

  if (node.kind != "operator" || !COMPARISONS.has(node.type)) {
    throw unsupported();
  }
  const path = fieldPath(node.left);
  const literal = node.right;
  if (!path?.length || literal?.kind != "literal" || !LITERAL_TYPES.has(literal.type)) {
    throw unsupported();
  }
  if (literal.type == "null" && node.type != "!=") {
    throw new IndexPredicateError(
      `"${expression}" compares with null. Only "!= null" is supported in an index condition.`
    );
  }
  if (literal.type != "null" && node.type == "!=") {
    throw new IndexPredicateError(
      `"${expression}" uses "!=" with a value. Only "!= null" is supported in an index condition.`
    );
  }
  return {path, operator: node.type, value: literal.value};
}

function flatten(node: any, expression: string): IndexCondition[] {
  if (node.kind == "operator" && node.type == "and") {
    return [...flatten(node.left, expression), ...flatten(node.right, expression)];
  }
  return [condition(node, expression)];
}

export function parseIndexPredicate(expression: string): IndexCondition[] {
  let tree: any;
  try {
    tree = parser.parse(expression);
  } catch (error) {
    throw new IndexPredicateError(`"${expression}" is not a valid expression: ${error.message}`);
  }
  return flatten(tree, expression);
}
