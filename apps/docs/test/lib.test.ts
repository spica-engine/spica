import {describe, expect, it} from "vitest";
import {absolutizeMarkdownLinks} from "../app/lib/markdown.ts";
import {highlight} from "../app/lib/search.ts";
import {canonicalUrl} from "../app/lib/seo.ts";

describe("absolutizeMarkdownLinks", () => {
  it("prefixes root-relative links and images with the origin and base path", () => {
    expect(
      absolutizeMarkdownLinks("[a](/x) ![b](/y.png) [c](https://z.com)", "https://d.io", "/docs/")
    ).toBe("[a](https://d.io/docs/x) ![b](https://d.io/docs/y.png) [c](https://z.com)");
  });

  it("leaves protocol-relative links alone", () => {
    expect(absolutizeMarkdownLinks("[a](//cdn.io/x)", "https://d.io", "/")).toBe("[a](//cdn.io/x)");
  });
});

describe("canonicalUrl", () => {
  it("ends with exactly one slash", () => {
    expect(canonicalUrl("https://d.io", "/")).toBe("https://d.io/");
    expect(canonicalUrl("https://d.io/", "/buckets/rules")).toBe("https://d.io/buckets/rules/");
  });
});

describe("highlight", () => {
  it("marks matched terms case-insensitively", () => {
    expect(highlight("Bucket rules and RULES", ["rules"])).toEqual([
      {text: "Bucket ", match: false},
      {text: "rules", match: true},
      {text: " and ", match: false},
      {text: "RULES", match: true}
    ]);
  });

  it("escapes regular expression characters in terms", () => {
    expect(highlight("a.b", ["."])).toEqual([
      {text: "a", match: false},
      {text: ".", match: true},
      {text: "b", match: false}
    ]);
  });
});
