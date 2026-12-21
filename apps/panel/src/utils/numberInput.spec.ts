import {describe, it, expect} from "@jest/globals";
import {formatNumber, parseNumberInput} from "./numberInput";

describe("parseNumberInput", () => {
  it("should parse plain numbers", () => {
    expect(parseNumberInput("12")).toEqual({ok: true, value: 12});
    expect(parseNumberInput("-3.5")).toEqual({ok: true, value: -3.5});
    expect(parseNumberInput(" 0 ")).toEqual({ok: true, value: 0});
    expect(parseNumberInput("1e3")).toEqual({ok: true, value: 1000});
    expect(parseNumberInput(".5")).toEqual({ok: true, value: 0.5});
  });

  it("should accept a decimal comma", () => {
    expect(parseNumberInput("12,5")).toEqual({ok: true, value: 12.5});
  });

  it("should accept thousands separators", () => {
    expect(parseNumberInput("1,234.5")).toEqual({ok: true, value: 1234.5});
    expect(parseNumberInput("1.234,5")).toEqual({ok: true, value: 1234.5});
    expect(parseNumberInput("1 234 567")).toEqual({ok: true, value: 1234567});
    expect(parseNumberInput("1,234,567")).toEqual({ok: true, value: 1234567});
  });

  it("should treat empty input as clearing the value", () => {
    expect(parseNumberInput("")).toEqual({ok: true, value: null});
    expect(parseNumberInput("   ")).toEqual({ok: true, value: null});
  });

  it("should reject anything that is not a number instead of erasing", () => {
    expect(parseNumberInput("12abc,5").ok).toBe(false);
    expect(parseNumberInput("abc").ok).toBe(false);
    expect(parseNumberInput("1.2.3").ok).toBe(false);
    expect(parseNumberInput("--1").ok).toBe(false);
    expect(parseNumberInput("Infinity").ok).toBe(false);
  });

  it("should reject fractions for integer fields", () => {
    expect(parseNumberInput("1.5", {integer: true}).ok).toBe(false);
    expect(parseNumberInput("15", {integer: true})).toEqual({ok: true, value: 15});
  });
});

describe("formatNumber", () => {
  it("should keep zero and limit precision", () => {
    expect(formatNumber(0)).toBe("0");
    expect(formatNumber(3320.8902908766117).replace(/[^\d]/g, "")).toBe("33208903");
  });
});
