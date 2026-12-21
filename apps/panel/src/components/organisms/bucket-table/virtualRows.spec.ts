import {describe, it, expect} from "@jest/globals";
import {visibleRowRange} from "./virtualRows";

describe("visibleRowRange", () => {
  it("should render the viewport plus overscan from the top", () => {
    expect(visibleRowRange(600, 0, 370, 37, 5)).toEqual({start: 0, end: 15});
  });

  it("should follow the scroll position", () => {
    expect(visibleRowRange(600, 3700, 370, 37, 5)).toEqual({start: 95, end: 115});
  });

  it("should clamp to the row count", () => {
    expect(visibleRowRange(20, 10000, 370, 37, 5)).toEqual({start: 5, end: 20});
    expect(visibleRowRange(10, 0, 370, 37, 5)).toEqual({start: 0, end: 10});
  });

  it("should render nothing for an empty table", () => {
    expect(visibleRowRange(0, 0, 370, 37)).toEqual({start: 0, end: 0});
  });
});
