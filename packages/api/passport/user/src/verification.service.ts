import {Injectable, NotFoundException, Inject, BadRequestException, Logger} from "@nestjs/common";
import {ids, idOf} from "@spica-server/data";
import {Id} from "@spica-server/interface-data";
import {
  UserOptions,
  UserVerification,
  USER_OPTIONS,
  VERIFICATION_REPOSITORY,
  VerificationMessage,
  VerificationRepository
} from "@spica-server/interface-passport-user";
import {hash, encrypt, decrypt, BaseEncryptedData} from "@spica-server/core-encryption";
import {randomInt} from "crypto";
import {VerificationProviderRegistry} from "./providers/index.js";
import {UserConfigService} from "./config.service.js";

export const PASSWORDLESS_LOGIN_PURPOSE = "passwordless_login";
export const PASSWORD_RESET_PURPOSE = "password_reset";

const SESSION_PURPOSES = new Set([PASSWORDLESS_LOGIN_PURPOSE, PASSWORD_RESET_PURPOSE]);

export class InvalidMagicLinkUrlException extends BadRequestException {
  constructor(provider: string) {
    super(
      `Magic link needs the page of your app to open. Set a valid \`url\` for the '${provider}' provider in the user configuration.`
    );
  }
}

interface MagicLinkPayload {
  userId: string;
  value: string;
  provider: string;
  purpose: string;
  exp: number;
}

interface VerificationStrategyHandler {
  validatePreConditions(provider: string): Promise<void>;
  generateCode(id: Id, value: string, provider: string, purpose: string): string;
  buildSendPayload(rawCode: string, provider: string): Partial<VerificationMessage>;
}

@Injectable()
export class VerificationService {
  private readonly logger = new Logger(VerificationService.name);
  private readonly TTL_INDEX_EXPIRES_IN = 300;
  constructor(
    @Inject(VERIFICATION_REPOSITORY) private readonly verifications: VerificationRepository,
    private readonly providerRegistry: VerificationProviderRegistry,
    @Inject(USER_OPTIONS) private userOptions: UserOptions,
    private readonly userConfigService: UserConfigService
  ) {}

  async startVerificationProcess(
    id: Id,
    value: string,
    strategy: string,
    provider: string,
    purpose: string,
    linkUrl?: string
  ) {
    const verificationProvider = this.providerRegistry.getProvider(provider);
    if (!verificationProvider.validateDestination(value)) {
      throw new BadRequestException(
        `Invalid destination format for provider '${provider}'. Please provide a valid ${provider} address.`
      );
    }

    const handler = this.getStrategyHandler(strategy, purpose, linkUrl);

    if (handler.validatePreConditions) {
      await handler.validatePreConditions(provider);
    }

    if (strategy == "MagicLink") {
      this.assertMagicLinkTarget(provider, purpose, linkUrl);
    }

    const rawCode = handler.generateCode(id, value, provider, purpose);
    const hashedCode = hash(rawCode, this.getHashSecret());

    const record = await this.upsertVerificationRecord(
      id,
      value,
      strategy,
      provider,
      purpose,
      hashedCode
    );

    await this.enforceAttemptLimit(record);

    const sendPayload = handler.buildSendPayload(rawCode, provider);
    return this.sendVerification(verificationProvider, value, provider, sendPayload, idOf(record));
  }

  async confirmVerificationProcess(
    id: Id,
    code: string,
    strategy: string,
    provider: string,
    purpose: string
  ): Promise<{
    userId: Id;
    destination: string;
    verifiedField: string;
    strategy: string;
    provider: string;
  }> {
    const verification = await this.verifications.consume({
      userId: id,
      strategy,
      provider,
      purpose
    });

    if (!verification) {
      throw new NotFoundException("No verification found");
    }

    const isCodeValid = hash(code, this.getHashSecret()) === verification.code;

    if (!isCodeValid) {
      throw new BadRequestException("Invalid verification code");
    }

    try {
      const verifiedField = this.providerRegistry.getProvider(provider).name;
      return {
        userId: verification.userId,
        destination: verification.destination,
        verifiedField,
        strategy,
        provider
      };
    } catch (error) {
      this.logger.error(
        "Error during verification process:",
        error instanceof Error ? error.stack : String(error)
      );
      throw new Error("Error during verification process");
    }
  }

  readMagicLinkToken(token: string, expectedPurpose?: string) {
    const payload = this.decryptMagicLinkToken(token);
    const isExpected = expectedPurpose
      ? payload.purpose == expectedPurpose
      : !SESSION_PURPOSES.has(payload.purpose);

    if (!isExpected) {
      throw new BadRequestException("This magic link can't be used here.");
    }

    return {
      userId: ids().forCollection("user").parse(payload.userId),
      provider: payload.provider,
      purpose: payload.purpose
    };
  }

  async confirmMagicLinkVerification(
    token: string,
    expectedPurpose?: string
  ): Promise<{
    userId: Id;
    destination: string;
    verifiedField: string;
    strategy: string;
    provider: string;
  }> {
    const {userId, provider, purpose} = this.readMagicLinkToken(token, expectedPurpose);
    return this.confirmVerificationProcess(userId, token, "MagicLink", provider, purpose);
  }

  private assertMagicLinkTarget(provider: string, purpose: string, url?: string) {
    if (url ? !URL.canParse(url) : SESSION_PURPOSES.has(purpose)) {
      throw new InvalidMagicLinkUrlException(provider);
    }

    if (!url && !this.userOptions.publicUrl) {
      throw new BadRequestException(
        "Public URL is not configured. Magic link verification requires a public URL."
      );
    }
  }

  private buildMagicLink(token: string, url?: string) {
    const link = new URL(url ?? `${this.userOptions.publicUrl}/passport/user/verify-magic-link`);
    link.searchParams.set("token", token);
    return link.toString();
  }

  private getMagicLinkMessage(provider: string, purpose: string) {
    switch (purpose) {
      case PASSWORDLESS_LOGIN_PURPOSE:
        return {subject: "Spica sign in", action: "Sign in"};
      case PASSWORD_RESET_PURPOSE:
        return {subject: "Spica password reset", action: "Reset your password"};
      default:
        return {subject: `Spica ${provider} verification`, action: `Verify your ${provider}`};
    }
  }

  private getStrategyHandler(
    strategy: string,
    purpose: string,
    linkUrl?: string
  ): VerificationStrategyHandler {
    switch (strategy) {
      case "Otp":
        return {
          validatePreConditions: provider => this.checkStrategyEnabled(provider, "Otp"),
          generateCode: () => this.random6Digit(),
          buildSendPayload: (code, provider) => ({
            code,
            metadata: {
              subject: "Spica verification code",
              text: `Your verification code for ${provider} is: ${code}`
            }
          })
        };
      case "MagicLink":
        return {
          validatePreConditions: provider => this.checkStrategyEnabled(provider, "MagicLink"),
          generateCode: (id, value, provider, purpose) =>
            this.generateMagicLinkToken(id, value, provider, purpose),
          buildSendPayload: (token, provider) => {
            const magicLinkUrl = this.buildMagicLink(token, linkUrl);
            const {subject, action} = this.getMagicLinkMessage(provider, purpose);
            return {
              magicLinkUrl,
              metadata: {subject, text: `${action} by clicking this link: ${magicLinkUrl}`}
            };
          }
        };
      default:
        throw new BadRequestException(`Unknown verification strategy: '${strategy}'`);
    }
  }

  private async upsertVerificationRecord(
    id: Id,
    value: string,
    strategy: string,
    provider: string,
    purpose: string,
    hashedCode: string
  ) {
    const result = await this.verifications.upsertPending(
      {userId: id, strategy, purpose},
      {destination: value, provider, code: hashedCode}
    );

    if (!result) {
      throw new BadRequestException("Failed to create verification record.");
    }

    return result;
  }

  private async enforceAttemptLimit(record: UserVerification) {
    const maxAttempts = await this.getUserConfigMaxAttempts();
    if (record.requestCount > maxAttempts) {
      throw new BadRequestException(
        "Too many verification attempts. Please wait a bit before trying again."
      );
    }
  }

  private async sendVerification(
    verificationProvider: ReturnType<VerificationProviderRegistry["getProvider"]>,
    destination: string,
    provider: string,
    sendPayload: Partial<VerificationMessage>,
    recordId: Id
  ) {
    try {
      const sendResult = await verificationProvider.send({
        destination,
        provider,
        ...sendPayload
      } as VerificationMessage);

      if (!sendResult.success) {
        await this.verifications.deleteById(recordId);
        throw new Error(sendResult.message || "Failed to send verification");
      }

      return {
        message: sendResult.message || "Verification sent successfully",
        value: destination,
        metadata: sendResult.metadata
      };
    } catch (error) {
      this.logger.error(
        `Error sending verification via ${provider}:`,
        error instanceof Error ? error.stack : String(error)
      );
      await this.verifications.deleteById(recordId);
      throw new BadRequestException(error.message || `Failed to send verification via ${provider}`);
    }
  }

  private generateMagicLinkToken(
    userId: Id,
    value: string,
    provider: string,
    purpose: string
  ): string {
    const secret = this.getEncryptionSecret();
    const ttl = this.userOptions.verificationCodeExpiresIn || this.TTL_INDEX_EXPIRES_IN;

    const payload: MagicLinkPayload = {
      userId: userId.toString(),
      value,
      provider,
      purpose,
      exp: Date.now() + ttl * 1000
    };

    const encrypted = encrypt(JSON.stringify(payload), secret);

    const combined = JSON.stringify({
      encrypted: encrypted.encrypted,
      iv: encrypted.iv,
      authTag: encrypted.authTag
    });

    return Buffer.from(combined).toString("base64url");
  }

  private decryptMagicLinkToken(token: string): MagicLinkPayload {
    const secret = this.getEncryptionSecret();

    let encryptedData: BaseEncryptedData;
    try {
      const decoded = Buffer.from(token, "base64url").toString("utf-8");
      encryptedData = JSON.parse(decoded);
    } catch {
      throw new BadRequestException("Invalid magic link token format.");
    }

    let payload: MagicLinkPayload;
    try {
      const decrypted = decrypt(encryptedData, secret);
      payload = JSON.parse(decrypted);
    } catch {
      throw new BadRequestException("Invalid or tampered magic link token.");
    }

    if (!payload.exp || Date.now() > payload.exp) {
      throw new BadRequestException("Magic link has expired.");
    }

    if (!payload.userId || !payload.value || !payload.provider || !payload.purpose) {
      throw new BadRequestException("Incomplete magic link token payload.");
    }

    return payload;
  }

  private async checkStrategyEnabled(provider: string, strategy: string): Promise<void> {
    const config = await this.userConfigService.getProviderVerificationConfig();
    if (!config) {
      throw new BadRequestException(
        "Provider verification config is not set. Please configure providerVerificationConfig to enable the strategy."
      );
    }

    const providerConfig = config.find(c => c.provider === provider && c.strategy === strategy);

    if (!providerConfig) {
      throw new BadRequestException(
        `${strategy} strategy is not enabled for provider '${provider}'. Update providerVerificationConfig to enable it.`
      );
    }
  }

  private random6Digit(): string {
    return randomInt(0, 1_000_000).toString().padStart(6, "0");
  }

  private getHashSecret(): string {
    if (!this.userOptions.verificationHashSecret) {
      throw new Error(
        "User hash secret is not configured. Please set USER_VERIFICATION_HASH_SECRET"
      );
    }
    return this.userOptions.verificationHashSecret;
  }

  private getEncryptionSecret(): string {
    if (!this.userOptions.providerEncryptionSecret) {
      throw new BadRequestException(
        "Provider encryption secret is not configured. Please set USER_PROVIDER_ENCRYPTION_SECRET."
      );
    }
    return this.userOptions.providerEncryptionSecret;
  }

  private async getUserConfigMaxAttempts(): Promise<number> {
    const config = await this.userConfigService.get();
    const maxAttempt = config?.options?.["verificationProcessMaxAttempt"];

    if (!maxAttempt) {
      throw new Error("User max attempt count not found.");
    }

    return maxAttempt;
  }
}
