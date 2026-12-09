import {idOf} from "@spica-server/data";
import {compileExpression, extractPropertyMap} from "@spica-server/expression";

export const CONDITION_VARIABLES = ["request", "principal"];

const MAX_CACHED_RULES = 1000;
const rules = new Map<string, (context: unknown) => unknown>();

function getRule(condition: string) {
  let rule = rules.get(condition);
  if (!rule) {
    // Policies are editable at any time, so retired conditions must not accumulate.
    if (rules.size >= MAX_CACHED_RULES) {
      rules.clear();
    }
    rule = compileExpression(condition, "match");
    rules.set(condition, rule);
  }
  return rule;
}

export function getConditionError(condition: string): string | undefined {
  try {
    compileExpression(condition, "match");
    const paths = extractPropertyMap(condition) as string[][];
    const unknown = paths.map(path => path[0]).find(name => !CONDITION_VARIABLES.includes(name));
    if (unknown) {
      return `Unknown variable "${unknown}". Available variables: ${CONDITION_VARIABLES.join(", ")}.`;
    }
  } catch (error) {
    return String(error.message).split("\n")[0];
  }
}

function createContext(request: any) {
  // WebSocket upgrade requests are plain IncomingMessages that have no Express `ip`.
  const ip: string | undefined = request.ip ?? request.socket?.remoteAddress;
  return {
    request: {
      // Dual-stack sockets report IPv4 clients as IPv4-mapped IPv6 addresses.
      ip: ip?.replace(/^::ffff:/, ""),
      method: request.method,
      time: new Date()
    },
    principal: {
      kind: request.strategyType?.toLowerCase(),
      id: idOf(request.user)?.toString()
    }
  };
}

export function createConditionEvaluator(
  request: any
): (statement: {condition?: string}) => boolean {
  let context: ReturnType<typeof createContext> | undefined;

  return statement => {
    if (!statement.condition) {
      return true;
    }
    context ??= createContext(request);
    try {
      return getRule(statement.condition)(context) === true;
    } catch {
      // A condition that can not be evaluated must never grant access.
      return false;
    }
  };
}
