import {describe, it, expect} from "@jest/globals";
import {computeHasMore, mergePage} from "./pagedList";
import {DEFAULT_KEY_FIELD as KEY} from "../utils/recordKey";

describe("mergePage", () => {
  it("replaces items for the first page", () => {
    expect(mergePage([{[KEY]: "a"}], [{[KEY]: "b"}], 0)).toEqual([{[KEY]: "b"}]);
  });

  it("appends later pages without duplicates", () => {
    expect(mergePage([{[KEY]: "a"}, {[KEY]: "b"}], [{[KEY]: "b"}, {[KEY]: "c"}], 2)).toEqual([
      {[KEY]: "a"},
      {[KEY]: "b"},
      {[KEY]: "c"}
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
