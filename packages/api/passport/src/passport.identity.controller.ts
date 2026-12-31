import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Header,
  Logger,
  InternalServerErrorException,
  Param,
  Post,
  Query,
  UnauthorizedException,
  UseGuards,
  UseInterceptors,
  Req,
  All,
  Inject,
  Res,
  Next,
  Optional,
  Headers
} from "@nestjs/common";
import {IdentityService} from "@spica-server/passport-identity";
import {
  Identity,
  IDENTITY_REPOSITORY,
  IdentityRepository,
  LoginCredentials
} from "@spica-server/interface-passport-identity";
import {UrlEncodedBodyParser} from "./body.js";
import {StrategyLoginService} from "./strategy/login.service.js";
import {RateLimitGuard} from "@spica-server/passport-user";
import {NUMBER, serializeError} from "@spica-server/core";
import {Schema} from "@spica-server/core-schema";
import {ID, ids, idOf} from "@spica-server/data";
import {COLLECTION_QUERY, CollectionQueryFacade, Id} from "@spica-server/interface-data";
import {
  STRATEGIES,
  STRATEGY_REPOSITORY,
  StrategyRepository,
  StrategyTypeServices
} from "@spica-server/interface-passport";
import {AuthFactor} from "@spica-server/passport-authfactor";
import {ClassCommander} from "@spica-server/replication";
import {CommandType} from "@spica-server/interface-replication";

const STRATEGY_COLLECTION = "strategy";

/**
 * @name passport
 */
@Controller("passport")
export class PassportIdentityController {
  readonly SESSION_TIMEOUT_MS = 60 * 1000;
  private readonly logger = new Logger(PassportIdentityController.name);
  identityToken = new Map<string, any>();
  refreshTokenMap = new Map<string, any>();

  setIdentityToken(id, token) {
    this.identityToken.set(id, token);
  }

  deleteIdentityToken(id) {
    this.identityToken.delete(id);
  }

  setRefreshToken(id, token) {
    this.refreshTokenMap.set(id, token);
  }

  deleteRefreshToken(id) {
    this.refreshTokenMap.delete(id);
  }

  setRefreshTokenCookie(res: any, token: string) {
    for (const options of this.identityService.getCookieOptions()) {
      res.cookie("refreshToken", token, options);
    }
  }

  constructor(
    private identityService: IdentityService,
    @Inject(IDENTITY_REPOSITORY) private identities: IdentityRepository,
    @Inject(STRATEGY_REPOSITORY) private strategyRepository: StrategyRepository,
    private authFactor: AuthFactor,
    private strategyLogins: StrategyLoginService,
    @Inject(STRATEGIES) private strategyTypes: StrategyTypeServices,
    @Inject(COLLECTION_QUERY) private queries: CollectionQueryFacade,
    @Optional() private commander: ClassCommander
  ) {
    if (this.commander) {
      this.commander.register(
        this,
        [
          this.setIdentityToken,
          this.deleteIdentityToken,
          this.setRefreshToken,
          this.deleteRefreshToken
        ],
        CommandType.SYNC
      );
    }
  }

  async getIdentity(identifier: string, password: string) {
    const identity = await this.identityService.identify(identifier, password);
    if (!identity) {
      throw new UnauthorizedException("Identifier or password was incorrect.");
    }
    return identity;
  }

  private async upsertStrategyIdentity({user}) {
    const identifier = user ? user.upn || user.id || user.name_id || user.email : undefined;

    if (!identifier) {
      throw new BadRequestException(
        "Response should include at least one of these values: upn, name_id, email, id."
      );
    }

    return (
      (await this.identities.findByIdentifier(identifier)) ??
      (await this.identities.insert({
        identifier,
        password: undefined,
        policies: [],
        lastPasswords: [],
        failedAttempts: [],
        lastLogin: undefined
      }))
    );
  }

  private async getStrategyIdentity(credentials: {state: string; code: string; secret: string}) {
    const account = await this.strategyLogins.redeem("identity", credentials);
    const identity = await this.identities.findById(ids().forCollection("identity").parse(account));
    if (!identity) {
      throw new UnauthorizedException("Identity does not exist.");
    }
    return identity;
  }

  async signIdentity(identity: Identity, expiresIn: number) {
    const lastLogin = new Date();
    const tokenSchema = this.identityService.sign({...identity, lastLogin}, expiresIn);
    const refreshTokenSchema = await this.identityService.signRefreshToken(identity);

    const id = idOf(identity).toString();
    // Enforce 2FA from the persisted record, not the in-memory AuthFactor map: that map is
    // per-replica and only synced opportunistically, so a replica that missed the registration
    // broadcast would otherwise skip the challenge and let the user bypass 2FA.
    if (identity.authFactor) {
      if (!this.authFactor.hasFactor(id)) {
        this.authFactor.register(id, identity.authFactor);
      }

      this.setIdentityToken(id, tokenSchema);
      this.setRefreshToken(id, refreshTokenSchema);

      setTimeout(() => {
        this.deleteIdentityToken(id);
        this.deleteRefreshToken(id);
      }, this.SESSION_TIMEOUT_MS);

      const challenge = await this.authFactor.start(id);
      const factorRes = {
        challenge,
        answerUrl: `passport/identify/${idOf(identity)}/factor-authentication`
      };
      return {factorRes};
    } else {
      await this.identityService.recordLogin(idOf(identity), lastLogin);
      return {tokenSchema, refreshTokenSchema};
    }
  }

  async _identify({identifier, password, state, code, secret, expires}: LoginCredentials, res) {
    const catchError = e => {
      if (!res.headersSent) {
        res.status(e.status || 500).json(e.response || e);
      }
    };

    const identity = await (
      state
        ? this.getStrategyIdentity({state, code, secret})
        : this.getIdentity(identifier, password)
    ).catch(catchError);
    if (!identity) {
      return;
    }

    const identifyResult = await this.signIdentity(identity, expires).catch(catchError);
    if (!identifyResult) {
      return;
    }

    const {refreshTokenSchema, factorRes, tokenSchema} = identifyResult;
    if (factorRes) {
      return res.status(200).json(factorRes);
    }

    this.setRefreshTokenCookie(res, refreshTokenSchema.token);
    return res.status(200).json(tokenSchema);
  }

  @Get("identify")
  async identify(
    @Query("identifier") identifier: string,
    @Query("password") password: string,
    @Query("state") state: string,
    @Res() res: any,
    @Query("expires", NUMBER) expires?: number
  ) {
    res.append(
      "Warning",
      `299 "Identify with 'GET' method has been deprecated. Use 'POST' instead."`
    );
    return this._identify({identifier, password, state, expires}, res);
  }

  @Post("identify")
  async identifyWithPost(
    @Body(Schema.validate("http://spica.internal/login"))
    credentials: LoginCredentials,
    @Res() res: any
  ) {
    this._identify(credentials, res);
  }

  @Post("identify/:id/factor-authentication")
  async authenticateWithFactor(@Param("id") id: string, @Body() body, @Res() res) {
    const hasFactor = this.authFactor.hasFactor(id);
    const token = this.identityToken.get(id);

    if (!hasFactor || !token) {
      throw new BadRequestException("Login with credentials session is not started or timeouted.");
    }

    if (Object.keys(body).indexOf("answer") == -1) {
      throw new BadRequestException("Body should include 'answer'.");
    }

    const {answer} = body;

    const isAuthenticated = await this.authFactor.authenticate(id, answer).catch(e => {
      this.deleteIdentityToken(id);
      this.deleteRefreshToken(id);
      throw new BadRequestException(serializeError(e));
    });

    if (!isAuthenticated) {
      this.deleteIdentityToken(id);
      this.deleteRefreshToken(id);

      throw new UnauthorizedException();
    }

    const refreshTokenSchema = this.refreshTokenMap.get(id);
    await this.identityService.recordLogin(ids().forCollection("identity").parse(id), new Date());
    this.setRefreshTokenCookie(res, refreshTokenSchema.token);
    return res.status(200).json(this.identityToken.get(id));
  }

  @Post("identity/session/refresh")
  async refreshToken(
    @Headers("authorization") accessToken: string,
    @Req() req: any,
    @Res() res: any
  ) {
    const {refreshToken} = req.cookies || {};

    if (!refreshToken) {
      throw new UnauthorizedException("Refresh token does not exist.");
    }

    let tokenSchema;
    try {
      tokenSchema = await this.identityService.refreshToken(accessToken, refreshToken);
    } catch (error) {
      throw new BadRequestException(serializeError(error));
    }
    res.status(200).json(tokenSchema);
  }

  @Get("identity/strategies")
  async strategies() {
    return this.queries.find(STRATEGY_COLLECTION, {
      where: {type: {eq: "saml"}},
      fields: {options: 0}
    });
  }

  @Get("identity/strategy/:id/url")
  @Header("Cache-Control", "no-store")
  @UseGuards(RateLimitGuard("login"))
  async getUrl(
    @Param("id", ID(STRATEGY_COLLECTION)) id: Id,
    @Query("redirect_url") redirectUrl: string
  ) {
    const strategy = await this.strategyRepository.findById(id);

    if (!strategy) {
      throw new BadRequestException("Strategy does not exist.");
    }

    if (strategy.type !== "saml") {
      throw new BadRequestException("Strategy type is not supported for identities.");
    }

    await this.strategyLogins.assertRedirectUrl("identity", redirectUrl);

    const service = this.strategyTypes.find(strategy.type, strategy.options.idp);

    const login = await service.getLoginUrl(strategy);

    if (!login) {
      throw new InternalServerErrorException("Cannot generate login url.");
    }

    const secret = await this.strategyLogins.start(
      "identity",
      String(idOf(strategy)),
      login.state,
      redirectUrl
    );

    return {...login, secret};
  }

  @Get("identity/strategy/:name/metadata")
  @Header("Content-type", "application/xml")
  metadata(@Param("name") name: string) {
    return this.strategyTypes.find("saml").createMetadata(name);
  }

  @All("identity/strategy/:id/complete")
  @UseInterceptors(UrlEncodedBodyParser())
  async complete(
    @Param("id", ID(STRATEGY_COLLECTION)) id: Id,
    @Body() body: unknown,
    @Query("state") stateId: string,
    @Query("code") code: string,
    @Res() res: any
  ) {
    if (typeof stateId != "string" || !stateId) {
      throw new BadRequestException("state query parameter is required.");
    }

    const strategy = await this.strategyRepository.findById(id);

    if (!strategy) {
      throw new BadRequestException("Strategy does not exist.");
    }

    if (strategy.type !== "saml") {
      throw new BadRequestException("Strategy type is not supported for identities.");
    }

    const service = this.strategyTypes.find(strategy.type, strategy.options.idp);

    const login = await this.strategyLogins.claim("identity", String(idOf(strategy)), stateId);

    let redirectUrl: string;
    try {
      const identity = await this.upsertStrategyIdentity(
        await service.assert(strategy, body, code)
      );
      redirectUrl = await this.strategyLogins.succeed(login, String(idOf(identity)));
    } catch (error) {
      this.logger.warn(`Login with the strategy has failed: ${error?.message ?? error}`);
      redirectUrl = this.strategyLogins.fail(login);
    }

    res.set("Cache-Control", "no-store");
    res.set("Referrer-Policy", "no-referrer");
    res.redirect(303, redirectUrl);
  }
}
