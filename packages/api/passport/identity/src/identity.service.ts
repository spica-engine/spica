import {Injectable, Inject, HttpException, HttpStatus} from "@nestjs/common";
import {
  Identity,
  IDENTITY_OPTIONS,
  IDENTITY_REPOSITORY,
  IdentityOptions,
  IdentityRepository
} from "@spica-server/interface-passport-identity";
import {Validator, hash as hashToken} from "@spica-server/core-schema";
import {Default} from "@spica-server/interface-core";
import {hash, compare} from "./hash.js";
import {JwtService, JwtSignOptions} from "@nestjs/jwt";
import {
  REFRESH_TOKEN_REPOSITORY,
  RefreshTokenRepository
} from "@spica-server/interface-passport-refresh_token";
import {v4 as uuidv4} from "uuid";
import {AuthFactor} from "@spica-server/passport-authfactor";
import {idOf} from "@spica-server/data";
import {Id} from "@spica-server/interface-data";
import {sessionCookiePaths} from "@spica-server/core";

@Injectable()
export class IdentityService {
  constructor(
    @Inject(IDENTITY_REPOSITORY) private identities: IdentityRepository,
    private validator: Validator,
    private jwt: JwtService,
    @Inject(REFRESH_TOKEN_REPOSITORY) private refreshTokens: RefreshTokenRepository,
    @Inject(IDENTITY_OPTIONS) private identityOptions: IdentityOptions,
    private authFactor: AuthFactor
  ) {}

  getPredefinedDefaults(): Default[] {
    return this.validator.defaults;
  }

  sign(identity: Identity, requestedExpires?: number) {
    const expiresIn = this.getAccessTokenExpiresIn(requestedExpires);

    type CustomJwtHeader = JwtSignOptions["header"] & {
      identifier?: string;
      policies?: string[];
    };

    const sanitizedAuthFactor = identity.authFactor
      ? this.authFactor.sanitizeFactorMeta(identity.authFactor)
      : undefined;

    const token = this.jwt.sign(
      {
        ...identity,
        password: undefined,
        lastPasswords: undefined,
        authFactor: sanitizedAuthFactor
      },
      {
        header: {
          identifier: identity.identifier,
          policies: identity.policies
        } as CustomJwtHeader,
        expiresIn
      }
    );

    return {
      scheme: "IDENTITY",
      token,
      issuer: "passport/identity"
    };
  }

  getAccessTokenExpiresIn(requestedExpiresIn?: number) {
    if (requestedExpiresIn) {
      return Math.min(requestedExpiresIn, this.identityOptions.maxExpiresIn);
    }
    return this.identityOptions.expiresIn;
  }

  async signRefreshToken(identity: Identity) {
    const expiresIn = this.identityOptions.refreshTokenExpiresIn;
    const token = this.jwt.sign({identifier: identity.identifier, uuid: uuidv4()}, {expiresIn});

    const hashedToken = this.hashRefreshToken(token);

    const tokenSchema = {
      token: hashedToken,
      identity: String(idOf(identity)),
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

    const identity = await this.findIdentityOfToken(accessToken);

    if (refreshTokenData.identity !== String(idOf(identity))) {
      return Promise.reject("Refresh and access token identifiers are mismatched");
    }

    const deactivatedBefore = identity["deactivateJwtsBefore"];
    if (
      typeof deactivatedBefore == "number" &&
      new Date(refreshTokenData.created_at).getTime() < deactivatedBefore * 1000
    ) {
      return Promise.reject("Refresh token was issued before the sessions were deactivated");
    }

    return Promise.resolve();
  }

  private async findIdentityOfToken(token: string) {
    const decodedToken = this.decode(token);
    const identifier = decodedToken ? decodedToken.identifier : undefined;

    const identity = await this.identities.findByIdentifier(identifier);

    if (!identity) {
      return Promise.reject("Identifier does not exist");
    }
    return identity;
  }

  async refreshToken(accessToken: string, refreshToken: string) {
    accessToken = this.extractAccessToken(accessToken);
    await this.verifyTokenCanBeRefreshed(accessToken, refreshToken);
    await this.verifyTokenCanBeUsed(accessToken, refreshToken);
    await this.updateRefreshTokenLastUsedAt(refreshToken);
    const identity = await this.findIdentityOfToken(accessToken);
    return this.sign(identity);
  }

  updateRefreshTokenLastUsedAt(token: string) {
    const hashedToken = this.hashRefreshToken(token);
    return this.refreshTokens.markUsed(hashedToken, new Date());
  }

  private hashRefreshToken(token: string): string {
    return hashToken(token, this.identityOptions.refreshTokenHashSecret);
  }

  getCookieOptions() {
    return sessionCookiePaths(this.identityOptions.publicUrl, "identity").map(path => ({
      httpOnly: true,
      secure: true,
      sameSite: "None",
      path,
      overwrite: true,
      // expects milliseconds but will be shown as seconds in the cookie header
      maxAge: this.identityOptions.refreshTokenExpiresIn * 1000
    }));
  }

  verify(token: string) {
    return this.jwt.verifyAsync(token);
  }

  decode<T extends string | {[key: string]: any} = {[key: string]: any}>(token: string): T | null {
    return this.jwt.decode(token) as unknown as T | null;
  }

  async identify(identifier: string, password: string): Promise<Identity | null> {
    if (!password) {
      return null;
    }
    const identity = await this.identities.findByIdentifier(identifier);

    if (!identity) {
      return null;
    }

    identity.failedAttempts = identity.failedAttempts || [];

    this.checkIdentityIsBlocked(identity);

    const matched = await compare(password, identity.password);

    let result;

    if (matched) {
      identity.failedAttempts = [];
      result = identity;
    } else {
      const isLimitReached =
        identity.failedAttempts.length == this.identityOptions.blockingOptions.failedAttemptLimit;

      if (isLimitReached) {
        identity.failedAttempts = [];
      }

      identity.failedAttempts.push(new Date());

      result = null;
    }

    await this.identities.updateLoginState(identifier, {
      failedAttempts: identity.failedAttempts,
      lastLogin: identity.lastLogin
    });

    this.checkIdentityIsBlocked(identity);

    return result;
  }

  async recordLogin(id: Id, lastLogin: Date) {
    await this.identities.updateById(id, {lastLogin});
  }

  // @internal
  async default(identity: Identity): Promise<void> {
    const hashedPassword = await hash(identity.password);
    await this.identities.insertIfMissing({...identity, password: hashedPassword});
  }

  isIdentityBlocked(identity: Identity) {
    const lastFailedAttempts = identity.failedAttempts.filter(
      attempt => attempt > identity.lastLogin
    );

    const isAttemptLimitReached =
      lastFailedAttempts.length == this.identityOptions.blockingOptions.failedAttemptLimit;

    const remainingBlockedSeconds = this.getRemainingBlockedSeconds(identity);

    return isAttemptLimitReached ? remainingBlockedSeconds > 0 : false;
  }

  getRemainingBlockedSeconds(identity: Identity) {
    const lastAttempt = identity.failedAttempts[identity.failedAttempts.length - 1];

    if (!lastAttempt) {
      return 0;
    }

    const secondsPassedFromLastFailedAttempt =
      (new Date().getTime() - lastAttempt.getTime()) / 1000;

    const remainingBlockedSeconds =
      this.identityOptions.blockingOptions.blockDurationMinutes * 60 -
      secondsPassedFromLastFailedAttempt;

    return remainingBlockedSeconds;
  }

  checkIdentityIsBlocked(identity: Identity) {
    if (this.isIdentityBlocked(identity)) {
      const remainingBlockedSeconds = this.getRemainingBlockedSeconds(identity);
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
}
