import {Inject, Injectable, BadRequestException, Logger, NotFoundException} from "@nestjs/common";
import {USER_REPOSITORY, UserRepository} from "@spica-server/interface-passport-user";
import {UserService} from "../user.service.js";
import {PASSWORD_RESET_PURPOSE, VerificationService} from "../verification.service.js";
import {UserConfigService} from "../config.service.js";
import {idOf} from "@spica-server/data";
import {Id} from "@spica-server/interface-data";

@Injectable()
export class PasswordResetService {
  private readonly logger = new Logger(PasswordResetService.name);

  constructor(
    private readonly userService: UserService,
    private readonly userConfigService: UserConfigService,
    private readonly verificationService: VerificationService,
    @Inject(USER_REPOSITORY) private readonly users: UserRepository
  ) {}

  async startForgotPasswordProcess(
    username: string,
    provider: "email" | "phone"
  ): Promise<{message: string}> {
    const {user, strategy, url} = await this.validateUserAndProvider(username, provider);

    await this.userService.isUserVerifiedProvider(user, provider);

    const providerField = user[provider] as any;
    const decryptedValue = this.userService.decryptField({
      encrypted: providerField.encrypted,
      iv: providerField.iv,
      authTag: providerField.authTag
    });

    await this.verificationService.startVerificationProcess(
      idOf(user),
      decryptedValue,
      strategy,
      provider,
      PASSWORD_RESET_PURPOSE,
      url
    );

    return {
      message: "Reset password verification code sent successfully."
    };
  }

  async verifyAndResetPassword(
    username: string,
    code: string,
    newPassword: string,
    provider: "email" | "phone"
  ) {
    try {
      const {user, strategy} = await this.validateUserAndProvider(username, provider);

      await this.userService.isUserVerifiedProvider(user, provider);

      const response = await this.verificationService.confirmVerificationProcess(
        idOf(user),
        code,
        strategy,
        provider,
        PASSWORD_RESET_PURPOSE
      );

      await this.updatePassword(response.userId, newPassword);
    } catch (error) {
      this.handleResetError(error);
    }

    return this.resetSuccess();
  }

  async resetPasswordWithMagicLink(token: string, newPassword: string) {
    try {
      const {provider} = this.verificationService.readMagicLinkToken(token, PASSWORD_RESET_PURPOSE);
      const config = await this.userConfigService.getResetPasswordConfig();

      if (!config?.some(p => p.provider == provider && p.strategy == "MagicLink")) {
        throw new BadRequestException("Provider or Reset password is not configured properly.");
      }

      const response = await this.verificationService.confirmMagicLinkVerification(
        token,
        PASSWORD_RESET_PURPOSE
      );

      await this.updatePassword(response.userId, newPassword);
    } catch (error) {
      this.handleResetError(error);
    }

    return this.resetSuccess();
  }

  private async updatePassword(userId: Id, newPassword: string) {
    const passwordUpdates = await this.userService.handlePasswordUpdate(userId, newPassword, true);
    await this.users.setFields(userId, passwordUpdates);
  }

  private handleResetError(error: Error): never {
    this.logger.error("Error during password reset:", error.stack);
    throw new BadRequestException("Failed to reset password.");
  }

  private resetSuccess() {
    return {
      message: "Password has been reset successfully. You can now log in with your new password."
    };
  }

  private async validateUserAndProvider(
    username: string,
    provider: "email" | "phone"
  ): Promise<{user: any; strategy: string; url?: string}> {
    const errorMessage = "Provider or Reset password is not configured properly.";
    const user = await this.users.findByUsername(username);
    if (!user) {
      throw new NotFoundException("User not found");
    }

    const resetPasswordProviders = await this.userConfigService.getResetPasswordConfig();
    if (!resetPasswordProviders || resetPasswordProviders.length === 0) {
      throw new BadRequestException(errorMessage);
    }

    const providerConfig = resetPasswordProviders.find(p => p.provider === provider);
    if (!providerConfig) {
      throw new BadRequestException(errorMessage);
    }

    return {user, strategy: providerConfig.strategy, url: providerConfig.url};
  }
}
