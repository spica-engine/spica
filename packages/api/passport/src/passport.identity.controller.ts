import {
  BadRequestException,
  Body,
  Controller,
  GatewayTimeoutException,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  InternalServerErrorException,
  Param,
  Post,
  Query,
  UnauthorizedException,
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
import {Subject, throwError} from "rxjs";
import {catchError, take, timeout} from "rxjs/operators";
import {UrlEncodedBodyParser} from "./body.js";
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
  assertObservers = new Map<string, Subject<any>>();

  setAssertObservers(id) {
    const subject = new Subject();
    this.assertObservers.set(id, subject);
    return subject;
  }

  deleteAssertObservers(id) {
    this.assertObservers.delete(id);
  }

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

  stateReqs = new Map<string, any>();

  constructor(
    private identityService: IdentityService,
    @Inject(IDENTITY_REPOSITORY) private identities: IdentityRepository,
    @Inject(STRATEGY_REPOSITORY) private strategyRepository: StrategyRepository,
    private authFactor: AuthFactor,
    @Inject(STRATEGIES) private strategyTypes: StrategyTypeServices,
    @Inject(COLLECTION_QUERY) private queries: CollectionQueryFacade,
    @Optional() private commander: ClassCommander
  ) {
    if (this.commander) {
      this.commander.register(
        this,
        [
          this.startIdentifyWithState,
          this.completeIdentifyWithState,
          this.setIdentityToken,
          this.deleteIdentityToken,
          this.setRefreshToken,
          this.deleteRefreshToken,
          this.setAssertObservers,
          this.deleteAssertObservers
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

  async startIdentifyWithState(state: string, expires: number) {
    let identity: Identity;

    if (!this.assertObservers.has(state)) {
      throw new BadRequestException("Authentication has failed due to invalid state.");
    }
    const observer = this.assertObservers.get(state);

    const {user} = await observer
      .pipe(
        timeout(this.SESSION_TIMEOUT_MS),
        take(1),
        catchError(error => {
          this.deleteAssertObservers(state);
          return throwError(
            error && error.name == "TimeoutError"
              ? new GatewayTimeoutException(
                  `Operation did not complete within ${this.SESSION_TIMEOUT_MS / 1000} seconds.`
                )
              : new UnauthorizedException(JSON.stringify(error))
          );
        })
      )
      .toPromise();
    this.deleteAssertObservers(state);

    const idenfitifer = user ? user.upn || user.id || user.name_id || user.email : undefined;

    if (!idenfitifer) {
      throw new BadRequestException(
        "Response should include at least one of these values: upn, name_id, email, id."
      );
    }

    identity = await this.identities.findByIdentifier(idenfitifer);

    if (!identity) {
      identity = await this.identities.insert({
        identifier: idenfitifer,
        password: undefined,
        policies: [],
        lastPasswords: [],
        failedAttempts: [],
        lastLogin: undefined
      });
    }

    await this.completeIdentifyWithState(state, identity, expires);
  }

  async completeIdentifyWithState(state: string, identity: Identity, expires: number) {
    const res = this.stateReqs.get(state);
    this.stateReqs.delete(state);
    if (!res || res.headersSent) {
      return;
    }

    const {tokenSchema, refreshTokenSchema, factorRes} = await this.signIdentity(identity, expires);

    if (factorRes) {
      return res.status(200).json(factorRes);
    }

    this.setRefreshTokenCookie(res, refreshTokenSchema.token);
    res.status(200).json(tokenSchema);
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

  async _identify(identifier: string, password: string, state: string, expires: number, res) {
    const catchError = e => {
      if (!res.headersSent) {
        res.status(e.status || 500).json(e.response || e);
      }
    };

    if (state) {
      this.stateReqs.set(state, res);
      setTimeout(() => this.stateReqs.delete(state), this.SESSION_TIMEOUT_MS);

      this.startIdentifyWithState(state, expires).catch(catchError);

      return;
    }

    const identity = await this.getIdentity(identifier, password).catch(catchError);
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
    return this._identify(identifier, password, state, expires, res);
  }

  @Post("identify")
  async identifyWithPost(
    @Body(Schema.validate("http://spica.internal/login"))
    {identifier, password, expires, state}: LoginCredentials,
    @Res() res: any
  ) {
    this._identify(identifier, password, state, expires, res);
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
  async getUrl(@Param("id", ID(STRATEGY_COLLECTION)) id: Id) {
    const strategy = await this.strategyRepository.findById(id);

    if (!strategy) {
      throw new BadRequestException("Strategy does not exist.");
    }

    if (strategy.type !== "saml") {
      throw new BadRequestException("Strategy type is not supported for identities.");
    }

    const service = this.strategyTypes.find(strategy.type, strategy.options.idp);

    const login = await service.getLoginUrl(strategy);

    if (!login) {
      throw new InternalServerErrorException("Cannot generate login url.");
    }

    this.setAssertObservers(login.state);

    return login;
  }

  @Get("identity/strategy/:name/metadata")
  @Header("Content-type", "application/xml")
  metadata(@Param("name") name: string) {
    return this.strategyTypes.find("saml").createMetadata(name);
  }

  @All("identity/strategy/:id/complete")
  @UseInterceptors(UrlEncodedBodyParser())
  @HttpCode(HttpStatus.NO_CONTENT)
  async complete(
    @Param("id", ID(STRATEGY_COLLECTION)) id: Id,
    @Body() body: unknown,
    @Query("state") stateId: string,
    @Query("code") code: string
  ) {
    if (!stateId) {
      throw new BadRequestException("state query parameter is required.");
    }

    if (!this.assertObservers.has(stateId)) {
      throw new BadRequestException("Authentication has failed due to invalid state.");
    }

    const strategy = await this.strategyRepository.findById(id);

    if (!strategy) {
      throw new BadRequestException("Strategy does not exist.");
    }

    if (strategy.type !== "saml") {
      throw new BadRequestException("Strategy type is not supported for identities.");
    }

    const service = this.strategyTypes.find(strategy.type, strategy.options.idp);

    const observer = this.assertObservers.get(stateId);

    return service
      .assert(strategy, body, code)
      .then(identity => observer.next(identity))
      .catch(e => {
        observer.error(e.toString());
      });
  }
}
