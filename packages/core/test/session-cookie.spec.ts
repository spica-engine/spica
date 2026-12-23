import {sessionCookiePath} from "@spica-server/core";

describe("sessionCookiePath", () => {
  it("should return an absolute path when the public url has no prefix", () => {
    expect(sessionCookiePath("https://example.com", "user")).toEqual("/passport/user/session");
  });

  it("should keep the prefix of the public url", () => {
    expect(sessionCookiePath("https://example.com/api", "user")).toEqual(
      "/api/passport/user/session"
    );
  });

  it("should ignore trailing slashes of the public url", () => {
    expect(sessionCookiePath("https://example.com/api/", "identity")).toEqual(
      "/api/passport/identity/session"
    );
  });

  it("should return an absolute path without a public url", () => {
    expect(sessionCookiePath(undefined, "identity")).toEqual("/passport/identity/session");
  });
});
