import {Id} from "@spica-server/interface-data";
import {VerificationService} from "../verification.service.js";
import {BadRequestException, ConflictException, Inject, Injectable} from "@nestjs/common";
import {DuplicateKeyError} from "@spica-server/data";
import {USER_REPOSITORY, UserRepository} from "@spica-server/interface-passport-user";
import {UserService} from "../user.service.js";
import {UserConfigService} from "../config.service.js";

@Injectable()
export class ProviderVerificationService {
  constructor(
    private readonly verificationService: VerificationService,
    private readonly userService: UserService,
    @Inject(USER_REPOSITORY) private readonly users: UserRepository,
    private readonly userConfigService: UserConfigService
  ) {}

  async startCredentialsVerification(
    id: Id,
    value: string,
    strategy: string,
    provider: string,
    purpose: string
  ): Promise<{message: string; value: string; metadata: Record<string, any>}> {
    const linkUrl = await this.findLinkUrl(provider, strategy);

    return this.verificationService.startVerificationProcess(
      id,
      value,
      strategy,
      provider,
      purpose,
      linkUrl
    );
  }

  // Accepting these on a GET would let a link scanner skip the button of the app page.
  async verifyOpenedMagicLink(token: string) {
    const {provider} = this.verificationService.readMagicLinkToken(token);

    if (await this.findLinkUrl(provider, "MagicLink")) {
      throw new BadRequestException("This magic link has to be confirmed on the page of the app.");
    }

    return this.validateCredentialsVerification(token, "MagicLink");
  }

  private async findLinkUrl(provider: string, strategy: string) {
    const config = await this.userConfigService.getProviderVerificationConfig();
    return config?.find(c => c.provider == provider && c.strategy == strategy)?.url;
  }

  async validateCredentialsVerification(
    code: string,
    strategy: string,
    id?: Id,
    provider?: string,
    purpose?: string
  ): Promise<{message: string; provider: string; destination: string}> {
    const response =
      strategy === "MagicLink"
        ? await this.verificationService.confirmMagicLinkVerification(code)
        : await this.verificationService.confirmVerificationProcess(
            id,
            code,
            strategy,
            provider,
            purpose
          );

    return this.persistVerifiedProvider(
      response.userId,
      response.destination,
      response.verifiedField,
      response.provider
    );
  }

  private async persistVerifiedProvider(
    userId: Id,
    destination: string,
    verifiedField: string,
    provider: string
  ): Promise<{message: string; provider: string; destination: string}> {
    const encryptedData = this.userService.encryptField(destination);

    await this.users
      .setFields(userId, {
        [verifiedField]: encryptedData,
        [`${verifiedField}_verified_at`]: new Date()
      })
      .catch(error => {
        throw error instanceof DuplicateKeyError
          ? new ConflictException(`This ${verifiedField} is already verified by another user.`)
          : error;
      });

    return {
      message: "Verification completed successfully",
      provider,
      destination
    };
  }
}
