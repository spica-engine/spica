import {describe, it, expect} from "@jest/globals";
import {policyDisplayName} from "./policyDisplayName";

describe("policyDisplayName", () => {
  it("spells API key the same way in every policy name", () => {
    expect(policyDisplayName("Api Key Full Access")).toBe("API Key Full Access");
    expect(policyDisplayName("ApiKey Read Only Access")).toBe("API Key Read Only Access");
  });

  it("leaves other names untouched", () => {
    expect(policyDisplayName("Bucket Full Access")).toBe("Bucket Full Access");
    expect(policyDisplayName(undefined)).toBe("");
  });
});
