import {describe, it, expect} from "@jest/globals";
import {PASSWORD_MIN_LENGTH, validateName, validatePassword} from "./credentialRules";

describe("validatePassword", () => {
  it("rejects passwords shorter than the minimum", () => {
    expect(PASSWORD_MIN_LENGTH).toBe(8);
    expect(validatePassword("abc", true)).toBe("Password must be at least 8 characters.");
    expect(validatePassword("abcdefgh", true)).toBeUndefined();
  });

  it("requires a password only when asked to", () => {
    expect(validatePassword("", true)).toBe("Password is required.");
    expect(validatePassword("", false)).toBeUndefined();
  });
});

describe("validateName", () => {
  it("writes the message in sentence case", () => {
    expect(validateName("Identifier", "ab")).toBe("Identifier must be at least 3 characters.");
    expect(validateName("Identifier", "abc")).toBeUndefined();
  });
});
