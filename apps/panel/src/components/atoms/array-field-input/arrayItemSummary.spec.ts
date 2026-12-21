import {describe, expect, it} from "@jest/globals";
import {summarizeArrayItem} from "./arrayItemSummary";

describe("summarizeArrayItem", () => {
  it("joins primitive values in schema order", () => {
    expect(summarizeArrayItem({weight: 2, label: "red", meta: {}}, {label: {}, weight: {}})).toBe("red · 2");
  });

  it("returns an empty summary for an empty item", () => {
    expect(summarizeArrayItem({}, {label: {}})).toBe("");
  });

  it("shows rich text as plain text and true booleans by name", () => {
    expect(
      summarizeArrayItem(
        {heading: "Intro", body: "<p>Hello <b>world</b></p>", done: true, hidden: false},
        {heading: {}, body: {}, done: {}, hidden: {}}
      )
    ).toBe("Intro · Hello world · done");
  });

  it("shows ISO timestamps as local date and time", () => {
    const iso = "2026-12-20T10:05:00.000Z";
    const local = new Date(iso);
    const pad = (n: number) => String(n).padStart(2, "0");
    const expected = `${local.getFullYear()}-${pad(local.getMonth() + 1)}-${pad(local.getDate())} ${pad(local.getHours())}:${pad(local.getMinutes())}`;
    expect(summarizeArrayItem({due: iso}, {due: {}})).toBe(expected);
  });
});
