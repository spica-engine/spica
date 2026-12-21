import type {Property, Properties} from "src/store/api/bucketApi";
import type {FieldKind, FieldRegistry} from "src/domain/fields/types";

export type ValidationErrors = {
  [key: string]: string | ValidationErrors | undefined;
};

export interface ValidationResult {
  isValid: boolean;
  errors: ValidationErrors;
}

export class BucketEntryValidator {
  constructor(private fieldRegistry: FieldRegistry) {}

  validate(
    value: Record<string, any>,
    properties: Properties,
    requiredFields: string[]
  ): ValidationResult {
    const errors: ValidationErrors = {};

    for (const [key, property] of Object.entries(properties || {})) {
      const field = this.fieldRegistry[property.type as FieldKind];

      if (!field) {
        continue;
      }

      const val = field.getSaveReadyValue(value[key], property);
      const required = Boolean(requiredFields?.includes(key));
      const msg = field.validateValue(val, property, required);
      
      if (msg) {
        errors[key] = msg as string;
      }
    }

    return {
      isValid: Object.keys(errors).length === 0,
      errors
    };
  }

  findFirstErrorId(errors: ValidationErrors, properties: Properties): string | null {
    for (const [key, property] of Object.entries(properties || {})) {
      const error = errors?.[key];
      if (!error) continue;
      if (typeof error === "object" && property?.properties) {
        const nestedId = this.findFirstErrorId(error, property.properties);
        if (nestedId) return nestedId;
      }
      if (property?.id) return property.id;
    }
    return null;
  }
}
