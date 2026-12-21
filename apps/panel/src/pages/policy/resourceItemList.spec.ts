import {describe, it, expect} from "@jest/globals";
import {buildResourceListEntries, filterResourceListEntries} from "./resourceItemList";

type Item = {_id: string; title: string};

const items: Item[] = [
  {_id: "6b1dc4c9eee37c22c9d7012b", title: "Products"},
  {_id: "6b1dbfd2eee37c22c9d6f849", title: "products"},
  {_id: "6b1dbfd2eee37c22c9d6f850", title: "Orders"}
];

const build = () =>
  buildResourceListEntries(
    items,
    item => item._id,
    item => item.title
  );

describe("buildResourceListEntries", () => {
  it("adds an id hint only to entries whose label is shared", () => {
    const entries = build();

    expect(entries.map(entry => entry.hint)).toEqual(["…d7012b", "…d6f849", undefined]);
  });

  it("keeps the original label", () => {
    expect(build()[1].label).toBe("products");
  });
});

describe("filterResourceListEntries", () => {
  it("returns every entry for an empty query", () => {
    expect(filterResourceListEntries(build(), "  ")).toHaveLength(3);
  });

  it("matches labels case-insensitively", () => {
    expect(filterResourceListEntries(build(), "PROD").map(entry => entry.id)).toEqual([
      "6b1dc4c9eee37c22c9d7012b",
      "6b1dbfd2eee37c22c9d6f849"
    ]);
  });

  it("matches ids", () => {
    expect(filterResourceListEntries(build(), "f850").map(entry => entry.label)).toEqual(["Orders"]);
  });
});
