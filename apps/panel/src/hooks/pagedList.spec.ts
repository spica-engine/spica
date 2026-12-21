import {describe, it, expect} from "@jest/globals";
import {computeHasMore, mergePage} from "./pagedList";

describe("mergePage", () => {
  it("replaces items for the first page", () => {
    expect(mergePage([{_id: "a"}], [{_id: "b"}], 0)).toEqual([{_id: "b"}]);
  });

  it("appends later pages without duplicates", () => {
    expect(mergePage([{_id: "a"}, {_id: "b"}], [{_id: "b"}, {_id: "c"}], 2)).toEqual([
      {_id: "a"},
      {_id: "b"},
      {_id: "c"}
    ]);
  });
});

describe("computeHasMore", () => {
  it("uses the total when the API reports one", () => {
    expect(computeHasMore(40, 61, 20, 20)).toBe(true);
    expect(computeHasMore(61, 61, 1, 20)).toBe(false);
  });

  it("falls back to a full last page when there is no total", () => {
    expect(computeHasMore(20, undefined, 20, 20)).toBe(true);
    expect(computeHasMore(25, undefined, 5, 20)).toBe(false);
    expect(computeHasMore(0, undefined, undefined, 20)).toBe(false);
  });
});
