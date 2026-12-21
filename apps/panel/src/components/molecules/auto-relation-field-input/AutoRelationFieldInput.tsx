import React, {useEffect, useMemo, useState} from "react";
import RelationFieldInput from "../../atoms/relation-field-input/RelationFieldInput";
import {useRelationInputHandlers} from "../../../hooks/useRelationInputHandlers";
import {relationValueId} from "../../../domain/relationTarget";

type RelationFieldInputProps = React.ComponentProps<typeof RelationFieldInput>;

type AutoRelationFieldInputProps = Omit<
  RelationFieldInputProps,
  "getOptions" | "loadMoreOptions" | "searchOptions" | "totalOptionsLength"
> & {
  bucketId?: string;
  getOptions?: RelationFieldInputProps["getOptions"];
  loadMoreOptions?: RelationFieldInputProps["loadMoreOptions"];
  searchOptions?: RelationFieldInputProps["searchOptions"];
  totalOptionsLength?: number;
};

const OPTIONS_KEY = "options";
const LABELS_KEY = "labels";

const asList = (value: unknown): unknown[] =>
  Array.isArray(value) ? value : value === null || value === undefined || value === "" ? [] : [value];

const labelOf = (item: unknown): string | undefined => {
  if (!item || typeof item !== "object") return undefined;
  const record = item as Record<string, unknown>;
  const label = [record.label, record.title, record.name].find(
    (candidate): candidate is string => typeof candidate === "string" && candidate.trim() !== ""
  );
  return label && label !== relationValueId(item) ? label : undefined;
};

/**
 * A relation input that works wherever it is rendered.
 *
 * The entry drawer prepares option loaders for top-level relations, but a relation nested
 * inside an object or array (and every relation inside a table cell editor) arrives without
 * them, and only as bare ids. This wrapper creates its own loaders when none are passed,
 * and looks up labels for ids that have none, so the chips show names instead of ids.
 */
const AutoRelationFieldInput: React.FC<AutoRelationFieldInputProps> = ({
  bucketId,
  value,
  getOptions,
  loadMoreOptions,
  searchOptions,
  totalOptionsLength,
  ...rest
}) => {
  const {relationStates, getOptionsMap, loadMoreOptionsMap, searchOptionsMap, ensureHandlers, initRelationValue} =
    useRelationInputHandlers();
  const ownsLoaders = !getOptions;
  const [loadersReady, setLoadersReady] = useState(false);

  useEffect(() => {
    if (!ownsLoaders || !bucketId) return;
    ensureHandlers(bucketId, OPTIONS_KEY);
    setLoadersReady(Boolean(getOptionsMap.current[OPTIONS_KEY]));
  }, [ownsLoaders, bucketId, ensureHandlers, getOptionsMap]);

  const unlabeledIds = useMemo(
    () =>
      asList(value)
        .filter(item => !labelOf(item))
        .map(item => relationValueId(item))
        .filter((id): id is string => Boolean(id)),
    [value]
  );
  const unlabeledKey = unlabeledIds.join(",");

  useEffect(() => {
    if (!bucketId || unlabeledIds.length === 0) return;
    initRelationValue(bucketId, LABELS_KEY, unlabeledIds);
    // unlabeledKey stands in for unlabeledIds, which is a new array on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bucketId, unlabeledKey, initRelationValue]);

  const labels = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of asList(relationStates[LABELS_KEY]?.initialFormattedValues)) {
      const id = relationValueId(item);
      const label = labelOf(item);
      if (id && label) map.set(id, label);
    }
    return map;
  }, [relationStates]);

  const labeledValue = useMemo(() => {
    if (labels.size === 0) return value;
    const relabel = (item: unknown) => {
      const id = relationValueId(item);
      if (!id || labelOf(item)) return item;
      const label = labels.get(id);
      return label ? {value: id, label} : item;
    };
    return Array.isArray(value) ? value.map(relabel) : relabel(value);
  }, [value, labels]);

  const resolvedGetOptions = getOptions ?? (loadersReady ? getOptionsMap.current[OPTIONS_KEY] : undefined);
  if (!resolvedGetOptions) {
    return <RelationFieldInput {...rest} value={labeledValue as any} getOptions={NO_OPTIONS} loadMoreOptions={NO_OPTIONS} searchOptions={NO_OPTIONS} totalOptionsLength={0} key="pending" />;
  }

  return (
    <RelationFieldInput
      {...rest}
      key="ready"
      value={labeledValue as any}
      getOptions={resolvedGetOptions}
      loadMoreOptions={loadMoreOptions ?? loadMoreOptionsMap.current[OPTIONS_KEY] ?? NO_OPTIONS}
      searchOptions={searchOptions ?? searchOptionsMap.current[OPTIONS_KEY] ?? NO_OPTIONS}
      totalOptionsLength={totalOptionsLength ?? relationStates[OPTIONS_KEY]?.total ?? 0}
    />
  );
};

const NO_OPTIONS = async () => [];

export default AutoRelationFieldInput;
