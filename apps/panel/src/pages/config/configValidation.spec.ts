import {describe, it, expect} from "@jest/globals";
import {
  getEffectiveDefault,
  parseNumericInput,
  validateConfigOptions,
  validateNumericValue
} from "./configValidation";
import type {ConfigSchemaProperty} from "../../store/api/configApi";

const userSchema: ConfigSchemaProperty = {
  type: "object",
  properties: {
    verificationProcessMaxAttempt: {type: "integer"},
    password: {
      type: "object",
      properties: {
        minLength: {type: "integer"},
        minNumber: {type: "integer"}
      }
    },
    rateLimits: {
      type: "object",
      properties: {
        login: {
          type: "object",
          properties: {
            limit: {type: "integer", minimum: 1},
            ttl: {type: "integer", minimum: 1}
          }
        }
      }
    }
  }
};

describe("validateNumericValue", () => {
  it("accepts empty values", () => {
    expect(validateNumericValue(undefined, "password.minLength", {type: "integer"})).toBeUndefined();
  });

  it("rejects negative, fractional and oversized values", () => {
    expect(validateNumericValue(-5, "password.minLength", {type: "integer"})).toBe("Must be 0 or more.");
    expect(validateNumericValue(2.5, "password.minLength", {type: "integer"})).toBe("Enter a whole number.");
    expect(validateNumericValue(500, "password.minLength", {type: "integer"})).toBe("Must be 128 or less.");
    expect(validateNumericValue(NaN, "password.minLength", {type: "integer"})).toBe("Enter a number.");
  });

  it("uses the schema minimum when present", () => {
    expect(validateNumericValue(0, "rateLimits.login.limit", {type: "integer", minimum: 1})).toBe("Must be 1 or more.");
  });
});

describe("validateConfigOptions", () => {
  it("collects errors from nested paths", () => {
    const errors = validateConfigOptions(userSchema, {
      verificationProcessMaxAttempt: 0,
      password: {minLength: -5, minNumber: 2},
      rateLimits: {login: {limit: 0, ttl: 1000}}
    });
    expect(errors).toEqual({
      verificationProcessMaxAttempt: "Must be 1 or more.",
      "password.minLength": "Must be 0 or more.",
      "rateLimits.login.limit": "Must be 1 or more."
    });
  });

  it("returns no errors for valid options", () => {
    expect(validateConfigOptions(userSchema, {password: {minLength: 8}})).toEqual({});
  });
});

describe("helpers", () => {
  it("describes effective defaults", () => {
    expect(getEffectiveDefault("password.minLength")).toBe("3");
    expect(getEffectiveDefault("rateLimits.login.ttl")).toBe("No limit");
    expect(getEffectiveDefault("verificationProcessMaxAttempt")).toBe("Not set");
  });

  it("parses numeric input, treating blank as unset", () => {
    expect(parseNumericInput("")).toBeUndefined();
    expect(parseNumericInput("12")).toBe(12);
    expect(Number.isNaN(parseNumericInput("abc"))).toBe(true);
  });
});
