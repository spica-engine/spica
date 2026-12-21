import type {Property, Properties} from "src/store/api/bucketApi";
import type {FieldKind, FieldRegistry} from "src/domain/fields/types";
import {relationValueId} from "../../../../domain/relationTarget";
import {toGeoPoint} from "../../../../domain/fields/location";

const isPlainObject = (value: unknown): value is Record<string, any> =>
  value !== null && typeof value === "object" && !Array.isArray(value) && !(value instanceof Date);

const isEmptyValue = (value: unknown) => value === undefined || value === null || value === "";

export class BucketEntryTransformer {
  constructor(private fieldRegistry: FieldRegistry) {}

  private fieldOf(property?: Property) {
    return property ? this.fieldRegistry[property.type as FieldKind] : undefined;
  }

  generateInitialValues(properties: Properties): Record<string, any> {
    return Object.keys(properties || {}).reduce(
      (acc: Record<string, any>, key) => {
        const property = properties[key];
        const field = this.fieldOf(property);

        if (property.type === "object" && property.properties) {
          acc[key] = this.generateInitialValues(property.properties);
        } else if (field) {
          acc[key] = field.getDefaultValue(property);
        } else {
          acc[key] = undefined;
        }

        return acc;
      },
      {} as Record<string, any>
    );
  }

  normalizeForSave(value: Record<string, any>, properties: Properties): Record<string, any> {
    const normalized: Record<string, any> = {};

    for (const [key, property] of Object.entries(properties || {})) {
      const field = this.fieldOf(property);
      normalized[key] = field ? field.getSaveReadyValue(value?.[key], property) : value?.[key];
    }

    return normalized;
  }

  /**
   * `original` is the stored value at the same path (edit mode only). Empty arrays and
   * objects are normally left out, but one the entry already had is kept, so saving an
   * unrelated change doesn't silently strip `[]` or `{}` from untouched nested data.
   */
  cleanValue(val: any, property: Property, required?: boolean, original?: unknown): any {
    switch (property?.type) {
      case "object": {
        if (!property.properties) return isPlainObject(val) ? val : undefined;
        if (!isPlainObject(val)) return undefined;
        const requiredKeys: string[] = Array.isArray(property.required) ? property.required : [];
        const cleaned: Record<string, any> = {};
        for (const [key, child] of Object.entries(property.properties as Properties)) {
          const childOriginal = isPlainObject(original) ? original[key] : undefined;
          const childValue = this.cleanValue(val[key], child, requiredKeys.includes(key), childOriginal);
          if (childValue !== undefined) cleaned[key] = childValue;
        }
        return Object.keys(cleaned).length || required || isPlainObject(original) ? cleaned : undefined;
      }
      case "array": {
        if (!Array.isArray(val)) return undefined;
        const originalItems = Array.isArray(original) ? original : [];
        const items = property.items
          ? val.map((item, index) => this.cleanValue(item, property.items, true, originalItems[index]))
          : val;
        const kept = items.filter(item => item !== undefined);
        return kept.length || required || Array.isArray(original) ? kept : undefined;
      }
      case "multiselect": {
        if (!Array.isArray(val)) return undefined;
        return val.length || required || Array.isArray(original) ? val : undefined;
      }
      case "relation": {
        const relatedKeyField = (property as any)?.relationState?.keyField;
        const extractId = (v: any): string | undefined => relationValueId(v, relatedKeyField);
        if ((property as any).relationType === "onetomany") {
          const list = Array.isArray(val) ? val : isEmptyValue(val) ? [] : [val];
          const ids = list.map(extractId).filter(Boolean);
          return ids.length || required ? ids : undefined;
        }
        return extractId(Array.isArray(val) ? val[0] : val);
      }
      case "location":
        return toGeoPoint(val);
      case "number":
        return typeof val === "number" && Number.isFinite(val) ? val : undefined;
      case "boolean":
        return typeof val === "boolean" ? val : undefined;
      case "date":
        // Send an ISO string: a Date object would also end up in the RTK cache, which must stay serializable.
        if (val instanceof Date) return isNaN(val.getTime()) ? undefined : val.toISOString();
        return isEmptyValue(val) ? undefined : val;
      default:
        return isEmptyValue(val) ? undefined : val;
    }
  }

  cleanAllValues(
    normalized: Record<string, any>,
    properties: Properties,
    requiredFields: string[],
    original?: Record<string, any> | null
  ): Record<string, any> {
    const cleaned: Record<string, any> = {};
    for (const [key, val] of Object.entries(normalized)) {
      const value = this.cleanValue(val, properties[key], requiredFields?.includes(key), original?.[key]);
      if (value !== undefined) cleaned[key] = value;
    }
    return cleaned;
  }

  toMergePatch(
    cleaned: Record<string, any>,
    original: Record<string, any> | null | undefined,
    properties: Properties
  ): Record<string, any> {
    const patch: Record<string, any> = {...cleaned};
    for (const [key, property] of Object.entries(properties || {})) {
      const before = original?.[key];
      if (isEmptyValue(before)) continue;
      if (!(key in cleaned)) {
        patch[key] = null;
      } else if (
        property?.type === "object" &&
        property.properties &&
        isPlainObject(before) &&
        isPlainObject(cleaned[key])
      ) {
        patch[key] = this.toMergePatch(cleaned[key], before, property.properties as Properties);
      }
    }
    return patch;
  }
}
