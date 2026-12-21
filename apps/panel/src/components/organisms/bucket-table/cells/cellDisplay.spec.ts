import {describe, it, expect} from "@jest/globals";
import {
  arrayItemLabel,
  formatLatLng,
  buildMergePatchValue,
  isEmptyValue,
  normalizeHexColor,
  richTextToPlain,
  singleLine,
  summarizeJson,
  summarizeObject,
  toGeoPoint,
  toLatLng,
  toSixDigitHex,
  emptyCellLabel
} from "./cellDisplay";

describe("cell display helpers", () => {
  it("should strip rich text to plain text", () => {
    expect(
      richTextToPlain('<p dir="ltr"><span style="white-space: pre-wrap;">Hello rich text</span></p><p>a &amp; b</p>')
    ).toBe("Hello rich text a & b");
    expect(richTextToPlain(undefined)).toBe("");
  });

  it("should keep multi-line text on one line", () => {
    expect(singleLine("Line one\nLine two")).toBe("Line one ⏎ Line two");
  });

  it("should summarize an object as key: value pairs", () => {
    expect(summarizeObject({width: 0, origin: {}, tags: [1, 2]})).toBe("width: 0 · origin: {} · tags: [2]");
  });

  it("should summarize JSON on one line without cutting tokens", () => {
    expect(summarizeJson({i: 1, nested: {deep: true}, flag: false})).toBe("{i: 1 · nested: {…} · flag: false}");
    expect(summarizeJson([1, "a", {x: 1}])).toBe("[1, a, {…}]");
    expect(summarizeJson(null)).toBe("");
  });

  it("should label array-of-object items by their first text property", () => {
    expect(arrayItemLabel({label: "first", qty: 5})).toBe("first");
    expect(arrayItemLabel({qty: 5})).toBe("qty: 5");
    expect(arrayItemLabel("x")).toBe("x");
  });

  it("should read GeoJSON points as [lng, lat]", () => {
    expect(toLatLng({type: "Point", coordinates: [28.97, 41.01]})).toEqual({lat: 41.01, lng: 28.97});
    expect(toLatLng({lat: 1, lng: 2})).toEqual({lat: 1, lng: 2});
    expect(toLatLng(null)).toBeNull();
    expect(toGeoPoint({lat: 41.01, lng: 28.97})).toEqual({type: "Point", coordinates: [28.97, 41.01]});
    expect(formatLatLng({lat: 41.008234567, lng: 28.9784})).toBe("41.00823, 28.9784");
  });

  it("should normalize hex colors", () => {
    expect(normalizeHexColor("#6DA519")).toBe("#6da519");
    expect(normalizeHexColor("abc")).toBe("#abc");
    expect(normalizeHexColor("red")).toBeNull();
    expect(normalizeHexColor({hex: "#ffffff"})).toBe("#ffffff");
    expect(toSixDigitHex("#abc")).toBe("#aabbcc");
  });

  it("should treat zero and false as values", () => {
    expect(isEmptyValue(0)).toBe(false);
    expect(isEmptyValue(false)).toBe(false);
    expect(isEmptyValue("")).toBe(true);
    expect(isEmptyValue([])).toBe(true);
  });
});

describe("buildMergePatchValue", () => {
  it("should null out removed keys at any depth", () => {
    expect(buildMergePatchValue({a: 1, b: {c: 1, d: 2}}, {a: 2, b: {c: 1}})).toEqual({a: 2, b: {c: 1, d: null}});
  });

  it("should replace arrays and primitives wholesale", () => {
    expect(buildMergePatchValue([1, 2], [3])).toEqual([3]);
    expect(buildMergePatchValue({a: 1}, null)).toBeNull();
  });
});

describe("emptyCellLabel", () => {
  it("names an empty cell after its field", () => {
    expect(emptyCellLabel(null, "tint")).toEqual({"aria-label": "tint, empty"});
    expect(emptyCellLabel("", "notes")).toEqual({"aria-label": "notes, empty"});
    expect(emptyCellLabel([], "tags")).toEqual({"aria-label": "tags, empty"});
  });

  it("adds nothing when the cell shows a value (its text is the name)", () => {
    expect(emptyCellLabel("#6da519", "tint")).toEqual({});
    expect(emptyCellLabel(["a"], "tags")).toEqual({});
    expect(emptyCellLabel(0, "price")).toEqual({});
  });
});
