import {describe, it, expect} from "@jest/globals";
import {buildSearchFilter, matchesSearch} from "./accessListQuery";

describe("buildSearchFilter", () => {
  it("returns the extra filter when the search is blank", () => {
    expect(buildSearchFilter("identifier", "  ", null)).toBeNull();
    expect(buildSearchFilter("identifier", "", {a: 1})).toEqual({a: 1});
  });

  it("builds an escaped, case-insensitive regex clause", () => {
    expect(buildSearchFilter("identifier", " user5.", null)).toEqual({
      identifier: {$regex: "user5\\.", $options: "i"}
    });
  });

  it("combines the search with an object filter", () => {
    expect(buildSearchFilter("username", "jane", {policies: "x"})).toEqual({
      $and: [{policies: "x"}, {username: {$regex: "jane", $options: "i"}}]
    });
  });
});

describe("matchesSearch", () => {
  it("matches any value case-insensitively", () => {
    expect(matchesSearch("KEY", "my key", undefined)).toBe(true);
    expect(matchesSearch("zzz", "my key")).toBe(false);
    expect(matchesSearch("", undefined)).toBe(true);
  });
});
