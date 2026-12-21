import {describe, it, expect} from "@jest/globals";
import {decodeSort, encodeSort, withTiebreaker} from "./bucketSort";
import {DEFAULT_KEY_FIELD as KEY} from "./recordKey";

describe("withTiebreaker", () => {
  it("should default to newest first by the key field", () => {
    expect(withTiebreaker(null, KEY)).toEqual({[KEY]: -1});
    expect(withTiebreaker({}, KEY)).toEqual({[KEY]: -1});
  });

  it("should append the key field in the direction of the last sort field", () => {
    expect(withTiebreaker({price: -1}, KEY)).toEqual({price: -1, [KEY]: -1});
    expect(withTiebreaker({price: 1}, KEY)).toEqual({price: 1, [KEY]: 1});
    expect(Object.keys(withTiebreaker({a: 1, b: -1}, KEY))).toEqual(["a", "b", KEY]);
  });

  it("should keep an explicit sort on the key field", () => {
    expect(withTiebreaker({[KEY]: 1}, KEY)).toEqual({[KEY]: 1});
    expect(withTiebreaker({price: 1, [KEY]: -1}, KEY)).toEqual({price: 1, [KEY]: -1});
  });

  it("should not mutate the given sort", () => {
    const sort = {price: 1 as const};
    withTiebreaker(sort, KEY);
    expect(sort).toEqual({price: 1});
  });
});

describe("encodeSort / decodeSort", () => {
  it("should round trip", () => {
    const sort = {price: -1 as const, "dims.width": 1 as const};
    expect(decodeSort(encodeSort(sort))).toEqual(sort);
    expect(encodeSort(sort)).toBe("price:desc,dims.width:asc");
  });

  it("should ignore malformed parts", () => {
    expect(decodeSort("price:up,:asc,title:asc")).toEqual({title: 1});
    expect(decodeSort("")).toBeNull();
    expect(decodeSort("garbage")).toBeNull();
    expect(encodeSort(null)).toBe("");
  });
});
