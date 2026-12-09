import {Policy, ActionMap} from "@spica-server/interface-passport-policy";
import {getConditionError} from "@spica-server/passport-guard";

export function getDuplicatedActionMaps(policy: Policy) {
  const actionMaps = new Map<string, ActionMap>();

  for (const [index, {action, condition}] of policy.statement.entries()) {
    const key = JSON.stringify([action, condition]);
    const actionMap = actionMaps.get(key);

    if (actionMap) {
      actionMap.indexes.push(index);
    } else {
      actionMaps.set(key, {action, indexes: [index]});
    }
  }

  return [...actionMaps.values()].filter(actionMap => actionMap.indexes.length >= 2);
}

export function getInvalidConditionMessages(policy: Policy) {
  const messages: string[] = [];

  for (const [index, {condition}] of policy.statement.entries()) {
    const error = condition === undefined ? undefined : getConditionError(condition);
    if (error) {
      messages.push(`statement[${index}] has an invalid condition: ${error}`);
    }
  }

  return messages;
}

export function createDuplicatedActionsErrorMessage(actionMaps: ActionMap[]) {
  const lines: string[] = [];

  for (const actionMap of actionMaps) {
    const statements = actionMap.indexes.map(index => `statement[${index}]`).join(", ");

    const line = `${statements} includes the same action: '${actionMap.action}'.`;

    lines.push(line);
  }

  return lines.join("\n");
}
