import {
  Injectable,
  Inject,
  UnauthorizedException,
  BadRequestException,
  HttpException,
  HttpStatus
} from "@nestjs/common";
import {HashedFields, Id} from "@spica-server/interface-data";
import {
  User,
  USER_OPTIONS,
  USER_REPOSITORY,
  UserOptions,
  UserRepository,
  DecryptedUser
} from "@spica-server/interface-passport-user";
import {Validator} from "@spica-server/core-schema";
import {Default} from "@spica-server/interface-core";
import {hash, compare} from "./hash.js";
import {JwtService, JwtSignOptions} from "@nestjs/jwt";
import {
  REFRESH_TOKEN_REPOSITORY,
  RefreshTokenRepository
} from "@spica-server/interface-passport-refresh_token";
import {v4 as uuidv4} from "uuid";
import {
  encrypt,
  decrypt,
  hash as hashValue,
  hash as hashToken,
  isEncryptedData
} from "@spica-server/core-encryption";
import {AuthFactor} from "@spica-server/passport-authfactor";
import {DuplicateKeyError, ids, idOf} from "@spica-server/data";
import {sessionCookiePaths} from "@spica-server/core";

const ENCRYPTED_ATTRIBUTES = ["email"];

@Injectable()
export class UserService {
  constructor(
    @Inject(USER_REPOSITORY) private users: UserRepository,
    private validator: Validator,
    private jwt: JwtService,
    @Inject(REFRESH_TOKEN_REPOSITORY) private refreshTokens: RefreshTokenRepository,
    @Inject(USER_OPTIONS) private userOptions: UserOptions,
    private authFactor: AuthFactor
  ) {}

  getPredefinedDefaults(): Default[] {
    return this.validator.defaults;
  }

  sign(user: User, requestedExpires?: number) {
    const expiresIn = this.getAccessTokenExpiresIn(requestedExpires);

    type CustomJwtHeader = JwtSignOptions["header"] & {
      username?: string;
      policies?: string[];
    };

    const sanitizedAuthFactor = user.authFactor
      ? this.authFactor.sanitizeFactorMeta(user.authFactor)
      : undefined;

    const token = this.jwt.sign(
      {
        ...user,
        password: undefined,
        lastPasswords: undefined,
        authFactor: sanitizedAuthFactor,
        attributes: this.decryptAttributes(user.attributes)
      },
      {
        header: {
          username: user.username,
          policies: user.policies
        } as CustomJwtHeader,
        expiresIn
      }
    );

    return {
      scheme: "USER",
      token,
      issuer: "passport/user"
    };
  }

  getAccessTokenExpiresIn(requestedExpiresIn?: number) {
    if (requestedExpiresIn) {
      return Math.min(requestedExpiresIn, this.userOptions.maxExpiresIn);
    }
    return this.userOptions.expiresIn;
  }

  async signRefreshToken(user: User) {
    const expiresIn = this.userOptions.refreshTokenExpiresIn;
    const token = this.jwt.sign({username: user.username, uuid: uuidv4()}, {expiresIn});

    const hashedToken = this.hashRefreshToken(token);

    const tokenSchema = {
      token: hashedToken,
      user: String(idOf(user)),
      created_at: new Date(),
      expired_at: new Date(Date.now() + expiresIn * 1000),
      last_used_at: undefined
    };

    await this.refreshTokens.insert(tokenSchema);

    return {...tokenSchema, token};
  }

  private extractAccessToken(authHeader: string) {
    return authHeader.split(" ")[1];
  }
  private isAllowedRefreshError(error: any): boolean {
    return error?.name === "TokenExpiredError";
  }

  private async verifyAccessTokenForRefresh(accessToken: string) {
    try {
      await this.verify(accessToken);
    } catch (error) {
      if (!this.isAllowedRefreshError(error)) {
        throw error;
      }
    }
  }

  private async verifyTokenCanBeRefreshed(accessToken: string, refreshToken: string) {
    await this.verifyAccessTokenForRefresh(accessToken);
    await this.verify(refreshToken);
  }

  private async verifyTokenCanBeUsed(accessToken: string, refreshToken: string) {
    const hashedToken = this.hashRefreshToken(refreshToken);
    const refreshTokenData = await this.refreshTokens.findByToken(hashedToken);
    if (!refreshTokenData) {
      return Promise.reject("Refresh token not found");
    }

    if (refreshTokenData.disabled) {
      return Promise.reject("Refresh token is disabled");
    }

    const user = await this.findUserOfToken(accessToken);

    if (refreshTokenData.user !== String(idOf(user))) {
      return Promise.reject("Refresh and access token usernames are mismatched");
    }

    this.checkUserBan(user);

    const deactivatedBefore = user["deactivateJwtsBefore"];
    if (
      typeof deactivatedBefore == "number" &&
      new Date(refreshTokenData.created_at).getTime() < deactivatedBefore * 1000
    ) {
      return Promise.reject("Refresh token was issued before the sessions were deactivated");
    }

    return Promise.resolve();
  }

  private async findUserOfToken(token: string) {
    const decodedToken = this.decode(token);
    const username = decodedToken ? decodedToken.username : undefined;

    const user = await this.users.findByUsername(username);

    if (!user) {
      return Promise.reject("username does not exist");
    }
    return user;
  }

  async refreshToken(accessToken: string, refreshToken: string) {
    accessToken = this.extractAccessToken(accessToken);
    await this.verifyTokenCanBeRefreshed(accessToken, refreshToken);
    await this.verifyTokenCanBeUsed(accessToken, refreshToken);
    await this.updateRefreshTokenLastUsedAt(refreshToken);
    const user = await this.findUserOfToken(accessToken);
    return this.sign(user);
  }

  async revokeSession(refreshToken: string, everywhere: boolean) {
    const stored = await this.refreshTokens.findByToken(this.hashRefreshToken(refreshToken));
    if (!stored) {
      return;
    }

    await this.refreshTokens.setDisabled(idOf(stored), true);

    if (everywhere) {
      await this.users.setFields(ids().forCollection("user").parse(stored.user), {
        deactivateJwtsBefore: Date.now() / 1000
      });
    }
  }

  updateRefreshTokenLastUsedAt(token: string) {
    const hashedToken = this.hashRefreshToken(token);
    return this.refreshTokens.markUsed(hashedToken, new Date());
  }

  private hashRefreshToken(token: string): string {
    return hashToken(token, this.userOptions.refreshTokenHashSecret);
  }

  getCookieOptions() {
    return sessionCookiePaths(this.userOptions.publicUrl, "user").map(path => ({
      httpOnly: true,
      secure: true,
      sameSite: "None",
      path,
      overwrite: true,
      // expects milliseconds but will be shown as seconds in the cookie header
      maxAge: this.userOptions.refreshTokenExpiresIn * 1000
    }));
  }

  verify(token: string) {
    return this.jwt.verifyAsync(token);
  }

  decode<T extends string | {[key: string]: any} = {[key: string]: any}>(token: string): T | null {
    return this.jwt.decode(token) as unknown as T | null;
  }

  async login(username: string, password: string): Promise<User | null> {
    if (!password) {
      return null;
    }
    const user = await this.users.findByUsername(username);

    if (!user) {
      return null;
    }

    user.failedAttempts = user.failedAttempts || [];

    this.checkUserIsBlocked(user);
    this.checkUserBan(user);

    const matched = await compare(password, user.password);

    let result;

    if (matched) {
      user.failedAttempts = [];
      result = user;
    } else {
      const isLimitReached =
        user.failedAttempts.length == this.userOptions.blockingOptions.failedAttemptLimit;

      if (isLimitReached) {
        user.failedAttempts = [];
      }

      user.failedAttempts.push(new Date());

      result = null;
    }

    await this.users.updateLoginState(username, {
      failedAttempts: user.failedAttempts,
      lastLogin: user.lastLogin
    });

    this.checkUserIsBlocked(user);

    return result;
  }

  async recordLogin(id: Id, lastLogin: Date) {
    await this.users.setFields(id, {lastLogin});
  }

  // @internal
  async default(user: User): Promise<void> {
    const hashedPassword = await hash(user.password);
    await this.users.insertIfMissing({...user, password: hashedPassword});
  }

  isUserBlocked(user: User) {
    user.failedAttempts = user.failedAttempts || [];
    const lastFailedAttempts = user.failedAttempts.filter(attempt => attempt > user.lastLogin);

    const isAttemptLimitReached =
      lastFailedAttempts.length == this.userOptions.blockingOptions.failedAttemptLimit;

    const remainingBlockedSeconds = this.getRemainingBlockedSeconds(user);

    return isAttemptLimitReached ? remainingBlockedSeconds > 0 : false;
  }

  getRemainingBlockedSeconds(user: User) {
    const lastAttempt = user.failedAttempts[user.failedAttempts.length - 1];

    if (!lastAttempt) {
      return 0;
    }

    const secondsPassedFromLastFailedAttempt =
      (new Date().getTime() - lastAttempt.getTime()) / 1000;

    const remainingBlockedSeconds =
      this.userOptions.blockingOptions.blockDurationMinutes * 60 -
      secondsPassedFromLastFailedAttempt;

    return remainingBlockedSeconds;
  }

  checkUserIsBlocked(user: User) {
    if (this.isUserBlocked(user)) {
      const remainingBlockedSeconds = this.getRemainingBlockedSeconds(user);
      throw new HttpException(
        {
          statusCode: HttpStatus.TOO_MANY_REQUESTS,
          message: `Too many failed login attempts. Try again after ${this.formatRemainingDuration(
            remainingBlockedSeconds
          )}.`,
          error: "Too Many Requests"
        },
        HttpStatus.TOO_MANY_REQUESTS
      );
    }
  }

  checkUserBan(user: User) {
    if (!user.bannedUntil) {
      return;
    }
    const bannedUntilDate = new Date(user.bannedUntil);
    if (!isNaN(bannedUntilDate.getTime()) && new Date() < bannedUntilDate) {
      const remainingSeconds = (bannedUntilDate.getTime() - new Date().getTime()) / 1000;
      throw new UnauthorizedException(
        `User is banned. Try again after ${this.formatRemainingDuration(remainingSeconds)}.`
      );
    }
  }

  formatRemainingDuration(remainingSeconds: number) {
    let result = [];

    const hours = Math.floor(remainingSeconds / (60 * 60));
    if (hours) {
      result.push(`${hours} hours`);
      remainingSeconds = remainingSeconds - hours * (60 * 60);
    }

    const minutes = Math.floor(remainingSeconds / 60);
    if (minutes) {
      result.push(`${minutes} minutes`);
      remainingSeconds = remainingSeconds - minutes * 60;
    }

    if (remainingSeconds) {
      result.push(`${Math.floor(remainingSeconds)} seconds`);
    }

    return result.join(" ");
  }

  encryptField(value: string) {
    return encrypt(value, this.getProviderEncryptionSecret(), this.getProviderHashSecret());
  }

  async setVerifiedEmail(id: Id, address: string): Promise<boolean> {
    try {
      await this.users.setFields(id, {
        email: this.encryptField(address),
        email_verified_at: new Date()
      });
      return true;
    } catch (error) {
      if (error instanceof DuplicateKeyError) {
        return false;
      }
      throw error;
    }
  }

  decryptField(encryptedField: {encrypted: string; iv: string; authTag: string}): string {
    return decrypt(encryptedField, this.getProviderEncryptionSecret());
  }

  decryptProviderFields(user: User): DecryptedUser {
    const decryptedUser: any = {...user};

    if (user.email) {
      decryptedUser.email = decrypt(user.email, this.getProviderEncryptionSecret());
    }

    if (user.phone) {
      decryptedUser.phone = decrypt(user.phone, this.getProviderEncryptionSecret());
    }

    if (user.attributes) {
      decryptedUser.attributes = this.decryptAttributes(user.attributes);
    }

    return decryptedUser;
  }

  encryptAttributes(attributes: Record<string, unknown>): Record<string, unknown> {
    return Object.fromEntries(
      Object.entries(attributes).map(([key, value]) =>
        ENCRYPTED_ATTRIBUTES.includes(key) && typeof value == "string"
          ? [key, encrypt(value, this.getProviderEncryptionSecret())]
          : [key, value]
      )
    );
  }

  decryptAttributes(attributes?: Record<string, unknown>): Record<string, unknown> | undefined {
    if (!attributes) {
      return attributes;
    }

    return Object.fromEntries(
      Object.entries(attributes).map(([key, value]) =>
        ENCRYPTED_ATTRIBUTES.includes(key) && isEncryptedData(value)
          ? [key, decrypt(value, this.getProviderEncryptionSecret())]
          : [key, value]
      )
    );
  }

  hashProviderValue(value: string): string {
    if (!value) {
      throw new BadRequestException("Value to hash is required.");
    }

    const secret = this.getProviderHashSecret();
    return hashValue(value, secret);
  }

  providerHashedFields(): HashedFields | undefined {
    const secret = this.userOptions.providerHashSecret;
    return secret ? {secret, fields: {email: "email.hash", phone: "phone.hash"}} : undefined;
  }

  private getProviderEncryptionSecret(): string {
    if (!this.userOptions.providerEncryptionSecret) {
      throw new BadRequestException(
        "User encryption secret is not configured. Please set USER_PROVIDER_ENCRYPTION_SECRET"
      );
    }
    return this.userOptions.providerEncryptionSecret;
  }

  private getProviderHashSecret(): string {
    if (!this.userOptions.providerHashSecret) {
      throw new BadRequestException(
        "Provider hash secret is not configured. Please set USER_PROVIDER_HASH_SECRET"
      );
    }
    return this.userOptions.providerHashSecret;
  }

  async handlePasswordUpdate(
    id: Id,
    newPassword: string,
    skipCurrentPasswordCheck: boolean = false
  ): Promise<{password: string; deactivateJwtsBefore?: number; lastPasswords?: string[]}> {
    const user = await this.users.findById(id);

    if (!user) {
      throw new BadRequestException("User not found");
    }

    const {password: currentPassword, lastPasswords} = user;
    const updates: any = {};

    if (!skipCurrentPasswordCheck) {
      const isEqual = await compare(newPassword, currentPassword);
      if (!isEqual) {
        updates.deactivateJwtsBefore = Date.now() / 1000;
      }
    } else {
      updates.deactivateJwtsBefore = Date.now() / 1000;
    }

    if (this.userOptions.passwordHistoryLimit > 0) {
      updates.lastPasswords = lastPasswords || [];
      updates.lastPasswords.push(currentPassword);

      if (updates.lastPasswords.length === this.userOptions.passwordHistoryLimit + 1) {
        updates.lastPasswords.shift();
      }

      const isOneOfLastPasswords = (
        await Promise.all(updates.lastPasswords.map(oldPw => compare(newPassword, oldPw)))
      ).includes(true);

      if (isOneOfLastPasswords) {
        throw new BadRequestException(
          `New password can't be the one of last ${this.userOptions.passwordHistoryLimit} passwords.`
        );
      }
    }

    updates.password = await hash(newPassword);

    return updates;
  }

  async isUserVerifiedProvider(user: User, provider: string): Promise<boolean> {
    const providerField = user[provider];

    if (!providerField) {
      return Promise.reject(`User does not have a ${provider} field.`);
    }

    if (!("encrypted" in providerField)) {
      return Promise.reject(`User ${provider} field is not properly configured.`);
    }

    return Promise.resolve(true);
  }
}
