import {sessionCookiePaths} from "@spica-server/core";

describe("sessionCookiePaths", () => {
  it("should return one path when the public url has no prefix", () => {
    expect(sessionCookiePaths("https://example.com", "user")).toEqual(["/passport/user/session"]);
  });

  it("should cover the root and the prefix of the public url", () => {
    expect(sessionCookiePaths("https://example.com/api", "user")).toEqual([
      "/passport/user/session",
      "/api/passport/user/session"
    ]);
  });

  it("should ignore trailing slashes of the public url", () => {
    expect(sessionCookiePaths("https://example.com/api/", "identity")).toEqual([
      "/passport/identity/session",
      "/api/passport/identity/session"
    ]);
  });

  it("should return one path without a public url", () => {
    expect(sessionCookiePaths(undefined, "identity")).toEqual(["/passport/identity/session"]);
  });
});
