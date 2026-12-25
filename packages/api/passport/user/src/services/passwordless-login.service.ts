import {Inject, Injectable, NotFoundException, BadRequestException, Logger} from "@nestjs/common";
import {USER_REPOSITORY, UserRepository} from "@spica-server/interface-passport-user";
import {UserService} from "../user.service.js";
import {
  InvalidMagicLinkUrlException,
  PASSWORDLESS_LOGIN_PURPOSE,
  VerificationService
} from "../verification.service.js";
import {UserConfigService} from "../config.service.js";
import {idOf} from "@spica-server/data";

@Injectable()
export class PasswordlessLoginService {
  private readonly logger = new Logger(PasswordlessLoginService.name);

  constructor(
    private readonly verificationService: VerificationService,
    private readonly userConfigService: UserConfigService,
    private userService: UserService,
    @Inject(USER_REPOSITORY) private users: UserRepository
  ) {}

  async start(username: string, provider: "email" | "phone") {
    const {providerConfig, user} = await this.validateAndGetUser(username, provider);

    const providerField = (user as any)[provider];

    await this.userService.isUserVerifiedProvider(user, provider);

    const value = this.userService.decryptField(providerField);

    try {
      const sendResult = await this.verificationService.startVerificationProcess(
        idOf(user),
        value,
        providerConfig.strategy,
        provider,
        PASSWORDLESS_LOGIN_PURPOSE,
        providerConfig.url
      );

      return {
        message: sendResult.message,
        metadata: sendResult.metadata
      };
    } catch (error) {
      if (error instanceof InvalidMagicLinkUrlException) {
        throw error;
      }
      this.logger.error(
        `Error starting passwordless verification via ${providerConfig.provider}:`,
        error instanceof Error ? error.stack : String(error)
      );
      throw new BadRequestException("Failed to send verification code");
    }
  }

  async verify(username: string, code: string, provider: "email" | "phone") {
    const {providerConfig, user} = await this.validateAndGetUser(username, provider);

    this.userService.checkUserIsBlocked(user);
    this.userService.checkUserBan(user);

    try {
      await this.verificationService.confirmVerificationProcess(
        idOf(user),
        code,
        providerConfig.strategy,
        provider,
        PASSWORDLESS_LOGIN_PURPOSE
      );

      return user;
    } catch (error) {
      this.logger.error(
        "Error verifying passwordless login",
        error instanceof Error ? error.stack : String(error)
      );
      throw new BadRequestException("Failed to complete passwordless login. Please try again.");
    }
  }

  async verifyMagicLink(token: string) {
    const {userId, provider} = this.verificationService.readMagicLinkToken(
      token,
      PASSWORDLESS_LOGIN_PURPOSE
    );
    const config = await this.userConfigService.getPasswordlessLoginConfig();
    const isEnabled = config?.passwordlessLoginProvider?.some(
      p => p.provider == provider && p.strategy == "MagicLink"
    );

    if (!isEnabled) {
      throw new BadRequestException("Passwordless login is not configured properly.");
    }

    const user = await this.users.findById(userId);

    if (!user) {
      throw new NotFoundException(`No user found`);
    }

    this.userService.checkUserIsBlocked(user);
    this.userService.checkUserBan(user);

    try {
      await this.verificationService.confirmMagicLinkVerification(
        token,
        PASSWORDLESS_LOGIN_PURPOSE
      );
    } catch (error) {
      this.logger.error(
        "Error verifying passwordless login",
        error instanceof Error ? error.stack : String(error)
      );
      throw new BadRequestException("Failed to complete passwordless login. Please try again.");
    }

    return user;
  }

  private async validateAndGetUser(username: string, provider: "email" | "phone") {
    const errorMessage = "Passwordless login is not configured properly.";
    const config = await this.userConfigService.getPasswordlessLoginConfig();

    if (!config) {
      throw new BadRequestException(errorMessage);
    }

    if (!config.passwordlessLoginProvider || !Array.isArray(config.passwordlessLoginProvider)) {
      throw new BadRequestException(errorMessage);
    }

    const providerConfig = config.passwordlessLoginProvider.find(p => p.provider === provider);

    if (!providerConfig) {
      throw new BadRequestException(errorMessage);
    }

    const user = await this.findUserByUsername(username);

    if (!user) {
      throw new NotFoundException(`No user found`);
    }

    return {providerConfig, user};
  }

  private findUserByUsername(username: string) {
    return this.users.findByUsername(username);
  }
}
