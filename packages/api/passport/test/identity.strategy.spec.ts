import {IdentityStrategy} from "../identity/src/identity.strategy";

describe("IdentityStrategy", () => {
  const strategyFor = (deactivateJwtsBefore?: number) =>
    new IdentityStrategy(
      {
        findByIdentifier: jest.fn().mockResolvedValue({identifier: "u", deactivateJwtsBefore})
      } as any,
      {secretOrKey: "secret"} as any
    );

  const request = (iat: number) => ({header: {identifier: "u"}, payload: {iat}});

  it("should accept a token issued in the same second as the deactivation", async () => {
    const user = await strategyFor(1000.7).validate(request(1000));

    expect(user).toBeDefined();
  });

  it("should reject a token issued before the deactivation second", async () => {
    await expect(strategyFor(1000.7).validate(request(999))).rejects.toThrow("Invalid JWT");
  });

  it("should accept any token when the user has no deactivation", async () => {
    expect(await strategyFor(undefined).validate(request(1))).toBeDefined();
  });
});
