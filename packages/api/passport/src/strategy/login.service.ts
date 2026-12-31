import {BadRequestException, Inject, Injectable, UnauthorizedException} from "@nestjs/common";
import {
  PASSPORT_OPTIONS,
  PassportOptions,
  STRATEGY_LOGIN_REPOSITORY,
  StrategyLogin,
  StrategyLoginRepository,
  StrategyLoginSubject
} from "@spica-server/interface-passport";
import {UserConfigService} from "@spica-server/passport-user";
import {createHash, randomBytes} from "crypto";

const ATTEMPT_LIFETIME_MS = 10 * 60 * 1000;
const CODE_LIFETIME_MS = 60 * 1000;

const createSecret = () => randomBytes(32).toString("base64url");
const digest = (value: string) => createHash("sha256").update(value).digest("hex");
const isExpired = (login: StrategyLogin) => login.expiresAt.getTime() <= Date.now();

/**
 * Binds a provider login to the client that started it. The one time code reaches only the browser
 * that signed in and the secret only the client that asked for the url, so both are needed.
 */
@Injectable()
export class StrategyLoginService {
  constructor(
    @Inject(STRATEGY_LOGIN_REPOSITORY) private readonly logins: StrategyLoginRepository,
    @Inject(PASSPORT_OPTIONS) private readonly options: PassportOptions,
    private readonly userConfig: UserConfigService
  ) {}

  async assertRedirectUrl(subject: StrategyLoginSubject, redirectUrl: unknown) {
    const allowed =
      subject == "user"
        ? await this.userConfig.getLoginRedirectUrls()
        : this.options.identityLoginRedirectUrls;
    if (typeof redirectUrl != "string" || !allowed?.includes(redirectUrl)) {
      const setting =
        subject == "user"
          ? "loginRedirectUrls of the user config"
          : "--passport-identity-login-redirect-urls";
      throw new BadRequestException(`redirect_url must be one of the urls in ${setting}.`);
    }
  }

  async start(
    subject: StrategyLoginSubject,
    strategy: string,
    state: string,
    redirectUrl: string
  ): Promise<string> {
    const secret = createSecret();
    await this.logins.add({
      state,
      strategy,
      subject,
      secret: digest(secret),
      redirectUrl,
      claimed: false,
      expiresAt: new Date(Date.now() + ATTEMPT_LIFETIME_MS),
      created_at: new Date()
    });
    return secret;
  }

  async claim(subject: StrategyLoginSubject, strategy: string, state: string) {
    const login = await this.logins.claim({state, strategy, subject});
    if (!login || isExpired(login)) {
      throw new BadRequestException("Authentication has failed due to invalid state.");
    }
    return login;
  }

  async succeed(login: StrategyLogin, account: string) {
    const code = createSecret();
    await this.logins.authorize(login.state, {
      code: digest(code),
      account,
      expiresAt: new Date(Date.now() + CODE_LIFETIME_MS)
    });
    return this.redirectTo(login, {code});
  }

  fail(login: StrategyLogin) {
    return this.redirectTo(login, {error: "authentication_failed"});
  }

  async redeem(
    subject: StrategyLoginSubject,
    {state, code, secret}: {state: unknown; code: unknown; secret: unknown}
  ): Promise<string> {
    if (typeof state != "string" || typeof code != "string" || typeof secret != "string") {
      throw new BadRequestException("state, code and secret are required.");
    }
    const login = await this.logins.redeem({
      state,
      subject,
      code: digest(code),
      secret: digest(secret)
    });
    if (!login || isExpired(login)) {
      throw new UnauthorizedException("Login with this strategy has failed or expired.");
    }
    return login.account;
  }

  // The fragment keeps the code out of server logs and Referer headers.
  private redirectTo(login: StrategyLogin, result: Record<string, string>) {
    return `${login.redirectUrl}#${new URLSearchParams({...result, state: login.state})}`;
  }
}
