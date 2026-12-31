import {withId} from "@spica-server/data";
import {BadRequestException, UnauthorizedException} from "@nestjs/common";
import {PassportUserController} from "../../src/passport.user.controller";
import {UserService} from "../src/user.service";

describe("logout", () => {
  const userId = "6b0b191d988a814684c8fec2";

  const createService = (stored: object | null) => {
    const users = {setFields: jest.fn().mockResolvedValue(undefined)};
    const refreshTokens = {
      findByToken: jest.fn().mockResolvedValue(stored),
      setDisabled: jest.fn().mockResolvedValue({})
    };
    const service = new UserService(
      users as any,
      {} as any,
      {} as any,
      refreshTokens as any,
      {refreshTokenHashSecret: "secret"} as any,
      {} as any
    );
    return {service, users, refreshTokens};
  };

  describe("service", () => {
    it("should disable only the presented refresh token", async () => {
      const {service, users, refreshTokens} = createService(withId({user: userId}, "t1"));

      await service.revokeSession("cookie", false);

      expect(refreshTokens.setDisabled).toHaveBeenCalledWith("t1", true);
      expect(users.setFields).not.toHaveBeenCalled();
    });

    it("should also stamp the deactivation time when logging out everywhere", async () => {
      const {service, users, refreshTokens} = createService(withId({user: userId}, "t1"));
      const before = Date.now() / 1000;

      await service.revokeSession("cookie", true);

      expect(refreshTokens.setDisabled).toHaveBeenCalledWith("t1", true);
      const [id, fields] = users.setFields.mock.calls[0];
      expect(String(id)).toBe(userId);
      expect(fields.deactivateJwtsBefore).toBeGreaterThanOrEqual(before);
    });

    it("should do nothing for an unknown refresh token", async () => {
      const {service, users, refreshTokens} = createService(null);

      await service.revokeSession("cookie", true);

      expect(refreshTokens.setDisabled).not.toHaveBeenCalled();
      expect(users.setFields).not.toHaveBeenCalled();
    });
  });

  describe("endpoint", () => {
    const create = () => {
      const userService = {
        revokeSession: jest.fn().mockResolvedValue(undefined),
        getCookieOptions: jest.fn().mockReturnValue(
          ["/passport/user/session", "/api/passport/user/session"].map(path => ({
            httpOnly: true,
            secure: true,
            sameSite: "None",
            path,
            maxAge: 1000
          }))
        )
      };
      const controller = new PassportUserController(
        userService as any,
        {} as any,
        {} as any,
        {} as any,
        {} as any,
        {} as any,
        {} as any
      );
      const res = {clearCookie: jest.fn(), status: jest.fn().mockReturnThis(), send: jest.fn()};
      return {controller, userService, res};
    };

    it("should revoke the session and clear the cookie", async () => {
      const {controller, userService, res} = create();

      await controller.logout({cookies: {refreshToken: "cookie"}}, res, {all: true});

      expect(userService.revokeSession).toHaveBeenCalledWith("cookie", true);
      expect(res.clearCookie.mock.calls).toEqual(
        ["/passport/user/session", "/api/passport/user/session"].map(path => [
          "refreshToken",
          {httpOnly: true, secure: true, sameSite: "None", path}
        ])
      );
      expect(res.status).toHaveBeenCalledWith(204);
    });

    it("should log out this device only by default", async () => {
      const {controller, userService, res} = create();

      await controller.logout({cookies: {refreshToken: "cookie"}}, res, undefined);

      expect(userService.revokeSession).toHaveBeenCalledWith("cookie", false);
    });

    it("should require the refresh cookie", async () => {
      const {controller, res} = create();

      await expect(controller.logout({}, res, {})).rejects.toBeInstanceOf(UnauthorizedException);
    });

    it("should reject a non boolean all", async () => {
      const {controller, res} = create();

      await expect(
        controller.logout({cookies: {refreshToken: "cookie"}}, res, {all: "yes"} as any)
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });
});
