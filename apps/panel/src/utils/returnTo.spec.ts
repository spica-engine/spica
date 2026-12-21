import {describe, it, expect} from "@jest/globals";
import {DEFAULT_AFTER_LOGIN, resolveReturnTo, toReturnTo} from "./returnTo";

describe("returnTo", () => {
  it("builds the path with query and hash", () => {
    expect(toReturnTo({pathname: "/bucket/1", search: "?a=1", hash: "#x"})).toBe("/bucket/1?a=1#x");
  });

  it("returns the requested in-app path", () => {
    expect(resolveReturnTo({from: "/bucket/1/2?filter=x"})).toBe("/bucket/1/2?filter=x");
  });

  it.each([
    undefined,
    null,
    {},
    {from: 42},
    {from: "https://evil.example"},
    {from: "//evil.example"},
    {from: "/\\evil.example"},
    {from: "relative"},
    {from: "/"},
    {from: "/passport/identify"}
  ])("falls back to the dashboard for %p", state => {
    expect(resolveReturnTo(state)).toBe(DEFAULT_AFTER_LOGIN);
  });
});
