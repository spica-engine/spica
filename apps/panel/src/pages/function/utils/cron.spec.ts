import {describe, it, expect} from "@jest/globals";
import {nextCronRuns, validateCron, listTimeZones} from "./cron";

describe("validateCron", () => {
  it.each(["* * * * *", "*/5 * * * *", "0 9 * * 1", "0 */3 * * *", "*/5 * * * * *", " 0 0 1 1 0 "])(
    "should accept %s",
    expression => {
      expect(validateCron(expression).valid).toBe(true);
    }
  );

  it("should report seconds for six fields", () => {
    expect(validateCron("*/5 * * * * *")).toEqual({valid: true, hasSeconds: true});
  });

  it.each([
    ["every 5 minutes", /Expected 5 fields/],
    ["", /required/],
    ["60 * * * *", /minute/],
    ["* 24 * * *", /hour/],
    ["* * 0 * *", /day of month/],
    ["* * * 13 *", /month/],
    ["* * * * 7", /day of week/],
    ["*/0 * * * *", /Step/],
    ["1-5 * * * *", /Unsupported/],
    ["1,2 * * * *", /Unsupported/]
  ])("should reject %s", (expression, message) => {
    const result = validateCron(expression);
    expect(result.valid).toBe(false);
    if (!result.valid) expect(result.error).toMatch(message);
  });
});

describe("nextCronRuns", () => {
  const from = new Date("2026-01-05T10:07:30Z");

  it("should list the next minutes for every minute", () => {
    expect(nextCronRuns("* * * * *", {from, timeZone: "UTC"}).map(d => d.toISOString())).toEqual([
      "2026-01-05T10:08:00.000Z",
      "2026-01-05T10:09:00.000Z",
      "2026-01-05T10:10:00.000Z"
    ]);
  });

  it("should honour steps", () => {
    expect(nextCronRuns("*/15 * * * *", {from, timeZone: "UTC", count: 2}).map(d => d.toISOString())).toEqual([
      "2026-01-05T10:15:00.000Z",
      "2026-01-05T10:30:00.000Z"
    ]);
  });

  it("should apply the timezone", () => {
    const [run] = nextCronRuns("0 9 * * *", {from, timeZone: "Europe/Istanbul", count: 1});
    expect(run.toISOString()).toBe("2026-01-06T06:00:00.000Z");
  });

  it("should match the day of week", () => {
    const [run] = nextCronRuns("0 9 * * 0", {from, timeZone: "UTC", count: 1});
    expect(run.toISOString()).toBe("2026-01-11T09:00:00.000Z");
  });

  it("should list seconds for six field expressions", () => {
    expect(nextCronRuns("*/20 * * * * *", {from, timeZone: "UTC"}).map(d => d.toISOString())).toEqual([
      "2026-01-05T10:07:40.000Z",
      "2026-01-05T10:08:00.000Z",
      "2026-01-05T10:08:20.000Z"
    ]);
  });

  it("should return nothing for impossible dates", () => {
    expect(nextCronRuns("0 0 31 2 *", {from, timeZone: "UTC"})).toEqual([]);
  });

  it("should return nothing for invalid input or timezone", () => {
    expect(nextCronRuns("nope", {from})).toEqual([]);
    expect(nextCronRuns("* * * * *", {from, timeZone: "Not/AZone"})).toEqual([]);
  });
});

describe("listTimeZones", () => {
  it("should include UTC and IANA zones", () => {
    const zones = listTimeZones();
    expect(zones).toContain("UTC");
    expect(zones).toContain("Europe/Istanbul");
  });
});
