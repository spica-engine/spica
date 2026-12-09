import {CustomOAuthService, pickVerifiedEmail} from "../src/strategy/services/oauth/custom";
import {GithubOAuthService} from "../src/strategy/services/oauth/github";
import {GoogleOAuthService} from "../src/strategy/services/oauth/google";

describe("pickVerifiedEmail", () => {
  const options = {address: "email", verified: "verified"};

  it("should read the address of a verified object", () => {
    expect(pickVerifiedEmail({email: "a@b.c", verified: true}, options)).toBe("a@b.c");
  });

  it("should ignore an unverified address", () => {
    expect(pickVerifiedEmail({email: "a@b.c", verified: false}, options)).toBeUndefined();
    expect(pickVerifiedEmail({email: "a@b.c"}, options)).toBeUndefined();
  });

  it("should accept the string true", () => {
    expect(pickVerifiedEmail({email: "a@b.c", verified: "true"}, options)).toBe("a@b.c");
  });

  it("should prefer the primary verified entry of a list", () => {
    const list = [
      {email: "old@b.c", verified: true, primary: false},
      {email: "new@b.c", verified: false, primary: true},
      {email: "main@b.c", verified: true, primary: true}
    ];
    expect(pickVerifiedEmail(list, options)).toBe("main@b.c");
  });

  it("should fall back to the first verified entry when none is primary", () => {
    const list = [
      {email: "x@b.c", verified: false},
      {email: "y@b.c", verified: true}
    ];
    expect(pickVerifiedEmail(list, options)).toBe("y@b.c");
  });

  it("should not fail on empty or unexpected responses", () => {
    expect(pickVerifiedEmail(undefined, options)).toBeUndefined();
    expect(pickVerifiedEmail([], options)).toBeUndefined();
    expect(pickVerifiedEmail("text", options)).toBeUndefined();
  });
});

describe("OAuth verified email", () => {
  const strategy = (verified_email?: object) =>
    ({
      options: {
        identifier: {base_url: "https://idp.test/me", params: {}, headers: {}, method: "get"},
        verified_email
      }
    }) as any;

  const serviceWith = (responses: Record<string, unknown>) => {
    const service = new CustomOAuthService({} as any, {} as any, {} as any);
    const sent: any[] = [];
    service.sendRequest = jest.fn(async details => {
      sent.push(details);
      const response = responses[details.base_url];
      if (response instanceof Error) {
        throw response;
      }
      return response;
    });
    return {service, sent};
  };

  const token = {access_token: "t"};

  it("should not return an email when the strategy does not ask for it", async () => {
    const {service} = serviceWith({"https://idp.test/me": {email: "a@b.c", verified: true}});

    const result = await service.getIdentifier(strategy(), token);

    expect(result.email).toBeUndefined();
  });

  it("should read the email from the user information", async () => {
    const {service, sent} = serviceWith({"https://idp.test/me": {email: "a@b.c", verified: true}});

    const result = await service.getIdentifier(
      strategy({address: "email", verified: "verified"}),
      token
    );

    expect(result.email).toBe("a@b.c");
    expect(sent).toHaveLength(1);
  });

  it("should read the email from a second request with the access token", async () => {
    const {service, sent} = serviceWith({
      "https://idp.test/me": {id: 1},
      "https://idp.test/emails": [{email: "a@b.c", verified: true, primary: true}]
    });

    const result = await service.getIdentifier(
      strategy({
        request: {base_url: "https://idp.test/emails", params: {}, headers: {}, method: "get"},
        address: "email",
        verified: "verified"
      }),
      token
    );

    expect(result.email).toBe("a@b.c");
    expect(sent[1].headers.Authorization).toBe("Bearer t");
  });

  it("should keep the login working when the second request fails", async () => {
    const {service} = serviceWith({
      "https://idp.test/me": {id: 1},
      "https://idp.test/emails": new Error("forbidden")
    });

    const result = await service.getIdentifier(
      strategy({
        request: {base_url: "https://idp.test/emails", params: {}, headers: {}, method: "get"},
        address: "email",
        verified: "verified"
      }),
      token
    );

    expect(result.user).toEqual({id: 1});
    expect(result.email).toBeUndefined();
  });
});

describe("OAuth presets", () => {
  const preset = (idp: string) => ({options: {idp, client_id: "id", client_secret: "s"}}) as any;

  it("should verify the Google email from the userinfo flag", () => {
    const stored = new GoogleOAuthService({} as any, {} as any, {} as any).prepareToInsert(
      preset("google")
    ) as any;

    expect(stored.options.verified_email).toEqual({address: "email", verified: "verified_email"});
  });

  it("should read the GitHub emails with the narrower default scope", () => {
    const stored = new GithubOAuthService({} as any, {} as any, {} as any).prepareToInsert(
      preset("github")
    ) as any;

    expect(stored.options.code.params.scope).toBe("user:email");
    expect(stored.options.verified_email).toMatchObject({
      request: {base_url: "https://api.github.com/user/emails"},
      address: "email",
      verified: "verified"
    });
  });
});
