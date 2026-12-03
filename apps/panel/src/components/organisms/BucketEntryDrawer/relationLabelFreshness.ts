import {relationValueId} from "../../../domain/relationTarget";

const idsOf = (value: unknown, keyField?: string): string[] =>
  (Array.isArray(value) ? value : [value])
    .map(item => relationValueId(item, keyField))
    .filter((id): id is string => id !== undefined);

export const formattedMatchesEntry = (
  entryValue: unknown,
  formatted: unknown,
  keyField?: string
): boolean => {
  const entryIds = idsOf(entryValue, keyField);
  const formattedIds = idsOf(formatted, keyField);
  return (
    entryIds.length === formattedIds.length && entryIds.every((id, i) => id === formattedIds[i])
  );
};
