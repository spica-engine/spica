import type {ConfigSchemaProperty} from "../../store/api/configApi";
import {getNestedValue} from "./configHelpers";

export type ConfigFieldErrors = Record<string, string>;

const PASSWORD_RULE_MAX = 128;

const EFFECTIVE_DEFAULTS: Record<string, string> = {
  "password.minLength": "3",
  "password.minLowercase": "0",
  "password.minUppercase": "0",
  "password.minNumber": "0",
  "password.minSpecialCharacter": "0"
};

export function getNumericBounds(
  path: string,
  schema: ConfigSchemaProperty
): {min: number; max?: number} {
  const min = typeof schema.minimum === "number" ? schema.minimum : path === "verificationProcessMaxAttempt" ? 1 : 0;
  const max = path.startsWith("password.") ? PASSWORD_RULE_MAX : undefined;
  return {min, max};
}

export function getEffectiveDefault(path: string): string {
  if (EFFECTIVE_DEFAULTS[path] !== undefined) return EFFECTIVE_DEFAULTS[path];
  if (path.startsWith("rateLimits.")) return "No limit";
  return "Not set";
}

export function validateNumericValue(
  value: unknown,
  path: string,
  schema: ConfigSchemaProperty
): string | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  if (typeof value !== "number" || Number.isNaN(value)) return "Enter a number.";
  if (schema.type === "integer" && !Number.isInteger(value)) return "Enter a whole number.";
  const {min, max} = getNumericBounds(path, schema);
  if (value < min) return `Must be ${min} or more.`;
  if (max !== undefined && value > max) return `Must be ${max} or less.`;
  return undefined;
}

export function validateConfigOptions(
  schema: ConfigSchemaProperty | undefined,
  options: Record<string, unknown>,
  basePath = ""
): ConfigFieldErrors {
  const errors: ConfigFieldErrors = {};
  if (!schema?.properties) return errors;

  for (const [key, propSchema] of Object.entries(schema.properties)) {
    const path = basePath ? `${basePath}.${key}` : key;
    if (propSchema.type === "object" && propSchema.properties) {
      Object.assign(errors, validateConfigOptions(propSchema, options, path));
      continue;
    }
    if (propSchema.type === "integer" || propSchema.type === "number") {
      const message = validateNumericValue(getNestedValue(options, path), path, propSchema);
      if (message) errors[path] = message;
    }
  }

  return errors;
}

export function parseNumericInput(raw: string): number | undefined {
  if (raw.trim() === "") return undefined;
  return Number(raw);
}
