import {describe, it, expect} from "@jest/globals";
import {naturalCompare, naturalSortBy} from "./naturalCompare";

describe("naturalCompare", () => {
  it("should order numeric parts by value", () => {
    expect(["fn-13", "fn-0", "fn-8", "fn-9", "fn-1"].sort(naturalCompare)).toEqual([
      "fn-0",
      "fn-1",
      "fn-8",
      "fn-9",
      "fn-13"
    ]);
  });

  it("should order file names naturally", () => {
    expect(["data-10.json", "data-2.json", "data-14.json"].sort(naturalCompare)).toEqual([
      "data-2.json",
      "data-10.json",
      "data-14.json"
    ]);
  });

  it("should ignore case", () => {
    expect(naturalCompare("Alpha", "alpha")).toBe(0);
  });

  it("should sort objects by a key without mutating the input", () => {
    const input = [{name: "b10"}, {name: "b2"}];
    expect(naturalSortBy(input, item => item.name).map(item => item.name)).toEqual(["b2", "b10"]);
    expect(input[0].name).toBe("b10");
  });
});
