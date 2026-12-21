import {describe, expect, it} from "@jest/globals";
import {isSameFormValue} from "./formValueEquality";

describe("isSameFormValue", () => {
  it("treats a re-emitted identical value as unchanged", () => {
    const value = {title: "a", tags: [{label: "x", qty: 1}], meta: {nested: {deep: [1, 2]}}};
    expect(isSameFormValue(value, JSON.parse(JSON.stringify(value)))).toBe(true);
  });

  it("ignores key order and undefined-vs-missing keys", () => {
    expect(isSameFormValue({a: 1, b: 2}, {b: 2, a: 1})).toBe(true);
    expect(isSameFormValue({a: 1, c: undefined}, {a: 1})).toBe(true);
  });

  it("compares dates by time", () => {
    expect(isSameFormValue({d: new Date(5)}, {d: new Date(5)})).toBe(true);
    expect(isSameFormValue({d: new Date(5)}, {d: new Date(6)})).toBe(false);
  });

  it("detects real edits, including nested and array changes", () => {
    expect(isSameFormValue({title: "a"}, {title: "b"})).toBe(false);
    expect(isSameFormValue({tags: [1, 2]}, {tags: [1, 2, 3]})).toBe(false);
    expect(isSameFormValue({m: {x: 1}}, {m: {x: 2}})).toBe(false);
    expect(isSameFormValue({flag: false}, {flag: null})).toBe(false);
    expect(isSameFormValue({list: []}, {list: {}})).toBe(false);
  });
});
