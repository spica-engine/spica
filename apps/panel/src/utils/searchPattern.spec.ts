import {describe, it, expect} from "@jest/globals";
import {caseInsensitivePattern, escapeRegex, foldForSearch} from "./searchPattern";

describe("caseInsensitivePattern", () => {
  it("should match the Turkish dotted and dotless i in either case", () => {
    const regex = new RegExp(caseInsensitivePattern("istanbul"), "i");
    expect(regex.test("İstanbul")).toBe(true);
    expect(regex.test("ıstanbul")).toBe(true);
    expect(regex.test("ISTANBUL")).toBe(true);
    expect(regex.test("istanbul")).toBe(true);
  });

  it("should match a dotted capital İ typed by the user against a plain i", () => {
    const regex = new RegExp(caseInsensitivePattern("İSTANBUL"), "i");
    expect(regex.test("istanbul")).toBe(true);
  });

  it("should match other non-ASCII letters in both cases", () => {
    const regex = new RegExp(caseInsensitivePattern("şeker"));
    expect(regex.test("Şeker")).toBe(true);
    expect(new RegExp(caseInsensitivePattern("ÇAY"), "i").test("çay")).toBe(true);
  });

  it("should escape regex specials", () => {
    expect(caseInsensitivePattern("a.b*(c)")).toBe("a\\.b\\*\\(c\\)");
    expect(new RegExp(caseInsensitivePattern("1+1")).test("1+1")).toBe(true);
    expect(new RegExp(caseInsensitivePattern("1+1")).test("11")).toBe(false);
  });

  it("should leave ASCII text other than i untouched", () => {
    expect(caseInsensitivePattern("alpha")).toBe("alpha");
  });
});

describe("escapeRegex", () => {
  it("should escape every special character", () => {
    expect(escapeRegex("^a$[b]{c}|d\\")).toBe("\\^a\\$\\[b\\]\\{c\\}\\|d\\\\");
  });
});

describe("foldForSearch", () => {
  it("should fold Turkish i variants and diacritics", () => {
    expect(foldForSearch("Bucket 04 İstanbul")).toContain("istanbul");
    expect(foldForSearch("ISTANBUL")).toBe("istanbul");
    expect(foldForSearch("Café")).toBe("cafe");
  });
});
