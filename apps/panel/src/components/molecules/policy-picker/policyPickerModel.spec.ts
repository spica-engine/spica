import {describe, it, expect} from "@jest/globals";
import {addPolicies, filterPolicyOptions, removePolicies} from "./policyPickerModel";

const options = [
  {id: "BucketFullAccess", label: "Bucket Full Access"},
  {id: "ApiKeyReadOnlyAccess", label: "API Key Read Only Access"},
  {id: "6b1d", label: "QA policy"}
];

describe("filterPolicyOptions", () => {
  it("matches labels and ids case-insensitively", () => {
    expect(filterPolicyOptions(options, "api key").map(o => o.id)).toEqual(["ApiKeyReadOnlyAccess"]);
    expect(filterPolicyOptions(options, "6B1D").map(o => o.id)).toEqual(["6b1d"]);
    expect(filterPolicyOptions(options, " ")).toHaveLength(3);
  });
});

describe("addPolicies / removePolicies", () => {
  it("keeps the selection free of duplicates", () => {
    expect(addPolicies(["a"], ["a", "b"])).toEqual(["a", "b"]);
    expect(removePolicies(["a", "b", "c"], ["b"])).toEqual(["a", "c"]);
  });
});
