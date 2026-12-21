import type {TypeProperties} from "@spica/ui-kit/dist/custom-hooks/useInputRepresenter";
import {buildEntryFieldOverrides} from "../../../atoms/entry-field-overrides/entryFieldOverrides";
import {FIELD_REGISTRY} from "../../../../domain/fields/registry";
import {FieldKind} from "../../../../domain/fields";

/**
 * Inline object and array editors render the same panel inputs as the entry drawer.
 * Without these overrides, nested values fall back to bare ui-kit inputs: a nested array
 * of objects shows "[object Object]", rich text shows raw HTML, stored files look empty,
 * and a nested relation crashes the page because it has no option loader.
 */
export const CELL_FIELD_OVERRIDES = buildEntryFieldOverrides();

export function cellObjectProperties(property: any): TypeProperties {
  if (!property?.properties) return {};
  const built = FIELD_REGISTRY[FieldKind.Object]?.buildValueProperty(property) as any;
  return (built?.properties ?? {}) as TypeProperties;
}

export function cellArrayItems(property: any): any {
  if (!property?.items) return undefined;
  const built = FIELD_REGISTRY[FieldKind.Array]?.buildValueProperty(property) as any;
  return built?.items;
}
