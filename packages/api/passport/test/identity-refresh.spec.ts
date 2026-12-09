import {withId} from "@spica-server/data";
import {IdentityService} from "../identity/src/identity.service";

describe("identity refresh", () => {
  const now = Date.now();

  const create = (identity: object, createdAt: number) => {
    const refreshTokens = {
      findByToken: jest.fn().mockResolvedValue({identity: "id-1", created_at: new Date(createdAt)}),
      markUsed: jest.fn().mockResolvedValue(undefined)
    };
    const identities = {
      findByIdentifier: jest.fn().mockResolvedValue(withId({identifier: "i", ...identity}, "id-1"))
    };
    const jwt = {
      verifyAsync: jest.fn().mockResolvedValue({}),
      decode: jest.fn().mockReturnValue({identifier: "i"}),
      sign: jest.fn().mockReturnValue("access")
    };
    return new IdentityService(
      identities as any,
      {} as any,
      jwt as any,
      refreshTokens as any,
      {refreshTokenHashSecret: "secret", expiresIn: 900} as any,
      {} as any
    );
  };

  it("should refuse a refresh token issued before the deactivation", async () => {
    const service = create({deactivateJwtsBefore: (now - 1000) / 1000}, now - 5000);

    await expect(service.refreshToken("IDENTITY access", "refresh")).rejects.toMatch(
      "before the sessions were deactivated"
    );
  });

  it("should refresh a token issued after the deactivation", async () => {
    const service = create({deactivateJwtsBefore: (now - 5000) / 1000}, now - 1000);

    await expect(service.refreshToken("IDENTITY access", "refresh")).resolves.toBeDefined();
  });

  it("should refresh when the identity was never deactivated", async () => {
    await expect(
      create({}, now - 5000).refreshToken("IDENTITY access", "refresh")
    ).resolves.toBeDefined();
  });
});
