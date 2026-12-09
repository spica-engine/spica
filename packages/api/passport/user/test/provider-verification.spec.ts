import {ConflictException} from "@nestjs/common";
import {DuplicateKeyError} from "@spica-server/data";
import {ProviderVerificationService} from "../src/services/provider.verification.service";

describe("ProviderVerificationService", () => {
  const confirmed = {
    userId: "u1",
    destination: "a@b.c",
    verifiedField: "email",
    strategy: "Otp",
    provider: "email"
  };

  const create = (setFields: jest.Mock) =>
    new ProviderVerificationService(
      {confirmVerificationProcess: jest.fn().mockResolvedValue(confirmed)} as any,
      {encryptField: jest.fn().mockReturnValue({hash: "h"})} as any,
      {setFields} as any
    );

  it("should persist the verified provider", async () => {
    const setFields = jest.fn().mockResolvedValue(undefined);

    const result = await create(setFields).validateCredentialsVerification(
      "123456",
      "Otp",
      "u1" as any,
      "email",
      "verify"
    );

    expect(result).toEqual({
      message: "Verification completed successfully",
      provider: "email",
      destination: "a@b.c"
    });
  });

  it("should answer 409 when the address is verified by another user", async () => {
    const setFields = jest.fn().mockRejectedValue(new DuplicateKeyError("dup", {}, undefined));

    const error = await create(setFields)
      .validateCredentialsVerification("123456", "Otp", "u1" as any, "email", "verify")
      .catch(e => e);

    expect(error).toBeInstanceOf(ConflictException);
  });

  it("should not hide other failures", async () => {
    const setFields = jest.fn().mockRejectedValue(new Error("db down"));

    const error = await create(setFields)
      .validateCredentialsVerification("123456", "Otp", "u1" as any, "email", "verify")
      .catch(e => e);

    expect(error.message).toBe("db down");
  });
});
