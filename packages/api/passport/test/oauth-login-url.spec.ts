import {CustomOAuthService, encodeQueryValue} from "../src/strategy/services/oauth/custom";
import {GithubOAuthService} from "../src/strategy/services/oauth/github";

describe("OAuth login url", () => {
  const service = new CustomOAuthService({} as any, {} as any, {} as any);

  const urlOf = (params: Record<string, string>) =>
    service.getLoginUrl({options: {code: {base_url: "https://idp.test/authorize", params}}} as any)
      .url;

  it("should encode spaces in scope", () => {
    expect(urlOf({scope: "email profile"})).toContain("scope=email%20profile&state=");
  });

  it("should keep already encoded values and plain redirect uris as they are", () => {
    const url = urlOf({
      scope: "openid%20email",
      redirect_uri: "https://api.test/passport/user/strategy/1/complete"
    });

    expect(url).toContain("scope=openid%20email&");
    expect(url).toContain("redirect_uri=https://api.test/passport/user/strategy/1/complete&");
  });

  it("should not double encode percent escapes", () => {
    expect(encodeQueryValue("a%2Fb c")).toBe("a%2Fb%20c");
  });
});

describe("OAuth presets", () => {
  const github = () => new GithubOAuthService({} as any, {} as any, {} as any);

  const scopeOf = (options: object) =>
    github().prepareToInsert({
      options: {idp: "github", client_id: "id", client_secret: "s", ...options}
    } as any).options.code.params.scope;

  it("should keep the default scope", () => {
    expect(scopeOf({})).toBe("user:email");
  });

  it("should let the strategy override the scope, even with an empty one", () => {
    expect(scopeOf({scope: "read:user"})).toBe("read:user");
    expect(scopeOf({scope: ""})).toBe("");
  });
});
