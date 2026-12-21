import {describe, it, expect} from "@jest/globals";
import {componentUrlError, detectDataShapeProblem, normalizeChartData} from "./transformComponentData";

describe("componentUrlError", () => {
  it.each(["https://example.com/stats", "http://localhost:4300/fn-execute/stats", "/fn-execute/stats"])(
    "should accept %s",
    url => {
      expect(componentUrlError(url)).toBeNull();
    }
  );

  it.each(["", "not a url", "ftp://example.com", "//example.com", "example.com/stats"])("should reject %s", url => {
    expect(componentUrlError(url)).not.toBeNull();
  });
});

describe("detectDataShapeProblem", () => {
  it("should accept Chart.js data", () => {
    expect(detectDataShapeProblem("line", {labels: ["a"], datasets: [{label: "x", data: [1]}]})).toBeNull();
  });

  it("should accept row data for charts", () => {
    expect(detectDataShapeProblem("bar", {data: [{date: "2026-01-01", value: 3}]})).toBeNull();
  });

  it("should accept plain numeric series for pie charts", () => {
    expect(detectDataShapeProblem("pie", {labels: ["a", "b"], data: [1, 2]})).toBeNull();
    expect(normalizeChartData({labels: ["a", "b"], data: [1, 2]}).datasets[0].data).toEqual([1, 2]);
  });

  it("should flag JSON that is not chart data", () => {
    expect(detectDataShapeProblem("line", {hello: "world"})).toMatch(/not recognized/);
  });

  it("should flag empty responses", () => {
    expect(detectDataShapeProblem("line", null)).toMatch(/no data/);
    expect(detectDataShapeProblem("table", {})).toMatch(/no data/);
  });

  it("should check table, card and statistic shapes", () => {
    expect(detectDataShapeProblem("table", {data: [{a: 1}]})).toBeNull();
    expect(detectDataShapeProblem("table", {rows: 1})).toMatch(/not recognized/);
    expect(detectDataShapeProblem("card", {title: "x"})).toBeNull();
    expect(detectDataShapeProblem("statistic", {main: {title: "x", value: 1}})).toBeNull();
    expect(detectDataShapeProblem("statistic", {value: 1})).toMatch(/not recognized/);
  });
});
