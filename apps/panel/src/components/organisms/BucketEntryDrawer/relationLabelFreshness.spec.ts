import {describe, expect, it} from "@jest/globals";
import {formattedMatchesEntry} from "./relationLabelFreshness";

describe("formattedMatchesEntry", () => {
  it("rejects labels cached for a previously opened document", () => {
    expect(formattedMatchesEntry("data2", {value: "data1", label: "related-data1"})).toBe(false);
  });

  it("accepts the label of the same related document", () => {
    expect(formattedMatchesEntry("data1", {value: "data1", label: "related-data1"})).toBe(true);
  });

  it("matches a populated related document by its key", () => {
    expect(formattedMatchesEntry({_id: "a", name: "x"}, {value: "a", label: "x"}, "_id")).toBe(true);
  });

  it("compares onetomany values as ordered id lists", () => {
    const formatted = [{value: "a", label: "A"}, {value: "b", label: "B"}];
    expect(formattedMatchesEntry(["a", "b"], formatted)).toBe(true);
    expect(formattedMatchesEntry(["a", "c"], formatted)).toBe(false);
    expect(formattedMatchesEntry(["a"], formatted)).toBe(false);
  });
});
