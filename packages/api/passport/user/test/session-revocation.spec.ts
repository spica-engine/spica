import {withId} from "@spica-server/data";
import {UnauthorizedException} from "@nestjs/common";
import {UserService} from "../src/user.service";
import {UserStrategy} from "../src/user.strategy";

describe("session revocation", () => {
  const userId = "user-1";
  const now = Date.now();

  const create = (user: object, tokenRecord: object | null) => {
    const users = {
      findByUsername: jest.fn().mockResolvedValue(withId({username: "u", ...user}, userId))
    };
    const refreshTokens = {
      findByToken: jest.fn().mockResolvedValue(tokenRecord),
      markUsed: jest.fn().mockResolvedValue(undefined)
    };
    const jwt = {
      verifyAsync: jest.fn().mockResolvedValue({}),
      decode: jest.fn().mockReturnValue({username: "u"}),
      sign: jest.fn().mockReturnValue("access")
    };
    const service = new UserService(
      users as any,
      {} as any,
      jwt as any,
      refreshTokens as any,
      {refreshTokenHashSecret: "secret", expiresIn: 900} as any,
      {} as any
    );
    return {service, refreshTokens};
  };

  const record = (createdAt: number, extra: object = {}) => ({
    user: userId,
    created_at: new Date(createdAt),
    ...extra
  });

  describe("refresh", () => {
    it("should refresh a token issued after the deactivation", async () => {
      const {service, refreshTokens} = create(
        {deactivateJwtsBefore: (now - 5000) / 1000},
        record(now - 1000)
      );

      await expect(service.refreshToken("USER access", "refresh")).resolves.toBeDefined();
      expect(refreshTokens.markUsed).toHaveBeenCalled();
    });

    it("should refuse a token issued before the deactivation", async () => {
      const {service, refreshTokens} = create(
        {deactivateJwtsBefore: (now - 1000) / 1000},
        record(now - 5000)
      );

      await expect(service.refreshToken("USER access", "refresh")).rejects.toMatch(
        "before the sessions were deactivated"
      );
      expect(refreshTokens.markUsed).not.toHaveBeenCalled();
    });

    it("should refresh when the user was never deactivated", async () => {
      const {service} = create({}, record(now - 5000));

      await expect(service.refreshToken("USER access", "refresh")).resolves.toBeDefined();
    });

    it("should refuse a banned user", async () => {
      const {service} = create({bannedUntil: new Date(now + 3600_000)}, record(now - 5000));

      await expect(service.refreshToken("USER access", "refresh")).rejects.toBeInstanceOf(
        UnauthorizedException
      );
    });

    it("should refresh once the ban is over", async () => {
      const {service} = create({bannedUntil: new Date(now - 1000)}, record(now - 5000));

      await expect(service.refreshToken("USER access", "refresh")).resolves.toBeDefined();
    });
  });

  describe("access token", () => {
    const strategy = (user: object) =>
      new UserStrategy(
        {findByUsername: jest.fn().mockResolvedValue({username: "u", ...user})} as any,
        {secretOrKey: "secret"} as any,
        new UserService({} as any, {} as any, {} as any, {} as any, {} as any, {} as any)
      );
    const request = {header: {username: "u"}, payload: {iat: Math.floor(now / 1000)}};

    it("should refuse a banned user", async () => {
      await expect(
        strategy({bannedUntil: new Date(now + 3600_000)}).validate(request)
      ).rejects.toBeInstanceOf(UnauthorizedException);
    });

    it("should accept a user whose ban is over or who was never banned", async () => {
      expect(await strategy({bannedUntil: new Date(now - 1000)}).validate(request)).toBeDefined();
      expect(await strategy({}).validate(request)).toBeDefined();
    });
  });
});
