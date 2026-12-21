import { describe, it, expect } from "@jest/globals";
import {
  activityNameTarget,
  buildActivityLink,
  formatActivityAction,
  formatActivityResource,
  toDateRange
} from "./activityUtils";

describe("formatActivityAction", () => {
  it("labels every action the API records, including PATCH", () => {
    expect(formatActivityAction(1)).toBe("Insert");
    expect(formatActivityAction(2)).toBe("Update");
    expect(formatActivityAction(3)).toBe("Delete");
    expect(formatActivityAction(4)).toBe("Partial update");
  });

  it("never shows a bare number", () => {
    expect(formatActivityAction(9)).toBe("Unknown (9)");
    expect(formatActivityAction(undefined)).toBe("-");
  });
});

describe("formatActivityResource", () => {
  it("names entries by bucket when the bucket is known", () => {
    const lookup = (kind: string, id: string) =>
      kind === "bucket" && id === "6b1dc4c9eee37c22c9d7012b" ? "Products" : undefined;
    expect(
      formatActivityResource(["bucket", "6b1dc4c9eee37c22c9d7012b", "data", "6b1dc4c9eee37c22c9d70200"], lookup)
    ).toBe("Entry …d70200 in bucket “Products”");
  });

  it("names entries, people and files once their names are known", () => {
    const names: Record<string, string> = {
      "bucket:b1": "Products",
      "entry:e1": "Laptop Pro",
      "identity:i1": "spica",
      "file:f1": "data-10.png",
      "webhook:w1": "Order hook"
    };
    const lookup = (kind: string, id: string) => names[`${kind}:${id}`];
    expect(formatActivityResource(["bucket", "b1", "data", "e1"], lookup)).toBe(
      "Entry “Laptop Pro” in bucket “Products”"
    );
    expect(formatActivityResource(["passport", "identity", "i1"], lookup)).toBe("Identity “spica”");
    expect(formatActivityResource(["storage", "f1"], lookup)).toBe("File “data-10.png”");
    expect(formatActivityResource(["webhook", "w1"], lookup)).toBe("Webhook “Order hook”");
  });

  it("knows which record to look up", () => {
    expect(activityNameTarget(["bucket", "b1", "data", "e1"])).toEqual({kind: "entry", id: "e1", bucketId: "b1"});
    expect(activityNameTarget(["passport", "apikey", "k1"])).toEqual({kind: "apikey", id: "k1"});
    expect(activityNameTarget(["storage", "f1"])).toEqual({kind: "file", id: "f1"});
    expect(activityNameTarget(["bucket", "b1"])).toBeUndefined();
    expect(activityNameTarget(["secret", "s1"])).toBeUndefined();
  });

  it("falls back to short ids", () => {
    expect(formatActivityResource(["secret", "6b1dc9786a03607a49ba6e37"])).toBe("Secret …ba6e37");
    expect(formatActivityResource(["passport", "user", "6b1dc9966a03607a49ba6e39"])).toBe(
      "User …ba6e39"
    );
    expect(formatActivityResource(["preference", "passport"])).toBe("Passport settings");
  });
});

describe("buildActivityLink", () => {
  it("links secrets to the secrets tab and skips deletions", () => {
    expect(buildActivityLink({ action: 1, resource: ["secret", "x"] })).toBe(
      "passport/secrets-and-variables/secrets"
    );
    expect(buildActivityLink({ action: 3, resource: ["bucket", "b"] })).toBeNull();
  });
});

describe("toDateRange", () => {
  it("returns nothing when no date is set", () => {
    expect(toDateRange("", "")).toEqual({});
  });

  it("fills the open end of the range", () => {
    const range = toDateRange("2026-01-01", "");
    expect(range.begin).toBe(new Date("2026-01-01T00:00:00").toISOString());
    expect(range.end).toBeDefined();
  });
});
