import type {FilterArrayItemType, FilterField} from "../components/prefabs/filter-panel/types";
import {filterFieldTypeOf} from "./filterFieldType";

type Property = {
  type?: string;
  title?: string;
  bucketId?: string;
  properties?: Record<string, Property>;
  items?: Property & {enum?: unknown[]};
};

const MAX_DEPTH = 4;
const ITEM_TYPES: Record<string, FilterArrayItemType> = {
  string: "string",
  textarea: "string",
  color: "string",
  richtext: "string",
  number: "number",
  integer: "number",
  date: "date",
  boolean: "boolean"
};

const enumOptionsOf = (property: Property) =>
  Array.isArray(property.items?.enum)
    ? property.items!.enum!.map(value => ({label: String(value), value: value as string | number}))
    : undefined;

/**
 * Every field of a bucket schema that the filter panel can target. Objects (and arrays of
 * objects) are opened up into their inner fields with dotted paths, at any depth, so
 * `dims › origin › x` is filterable. For an array of objects a condition matches when any
 * item matches, which is how MongoDB reads a dotted path through an array.
 */
export function buildFilterFields(
  properties: Record<string, Property> | undefined,
  parent?: {key: string; label: string; depth: number}
): FilterField[] {
  if (!properties) return [];
  const depth = parent?.depth ?? 0;
  if (depth >= MAX_DEPTH) return [];

  return Object.entries(properties).flatMap(([name, property]): FilterField[] => {
    if (!property || typeof property !== "object") return [];
    const key = parent ? `${parent.key}.${name}` : name;
    const ownLabel = property.title || name;
    const label = parent ? `${parent.label} › ${ownLabel}` : ownLabel;
    const group = parent?.label;
    const base = {key, label, ...(group ? {group} : {})};

    switch (property.type) {
      case "object":
        return buildFilterFields(property.properties, {key, label, depth: depth + 1});
      case "array": {
        const items = property.items;
        if (items?.type === "object") {
          return buildFilterFields(items.properties, {key, label, depth: depth + 1});
        }
        const itemType = items?.type ? ITEM_TYPES[items.type] : undefined;
        if (items?.enum && items.type !== "array") {
          return [{...base, type: "enum", enumOptions: enumOptionsOf(property)}];
        }
        return itemType ? [{...base, type: "array", itemType}] : [];
      }
      case "storage":
        return [{...base, type: "file"}];
      case "location":
        return [{...base, type: "location"}];
      case "json":
        return [{...base, type: "json"}];
      case "relation":
        return [{...base, type: "relation", relationBucketId: property.bucketId}];
      default: {
        // A single select is stored as a string with an `enum` list on the property itself.
        const ownEnum = (property as {enum?: unknown[]}).enum;
        if (Array.isArray(ownEnum) && ownEnum.length) {
          return [
            {...base, type: "enum", enumOptions: ownEnum.map(value => ({label: String(value), value: value as string | number}))}
          ];
        }
        const type = filterFieldTypeOf(property as any);
        return [
          {
            ...base,
            type,
            ...(type === "enum" ? {enumOptions: enumOptionsOf(property)} : {})
          }
        ];
      }
    }
  });
}
