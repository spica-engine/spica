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
  UseGuards,
  UseInterceptors,
  Req,
  All,
  Inject,
  Res,
  Next,
  Optional,
  Headers,
  Logger
} from "@nestjs/common";
import {UserService, RateLimitGuard, PasswordlessLoginService} from "@spica-server/passport-user";
import {
  User,
  LoginCredentials,
  USER_REPOSITORY,
  UserRepository
} from "@spica-server/interface-passport-user";
import {Subject, throwError} from "rxjs";
import {catchError, take, timeout} from "rxjs/operators";
import {UrlEncodedBodyParser} from "./body.js";
import {NUMBER, serializeError} from "@spica-server/core";
import {Schema} from "@spica-server/core-schema";
import {ID, ids, idOf, withId} from "@spica-server/data";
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
export class PassportUserController {
  readonly SESSION_TIMEOUT_MS = 60 * 1000;
  private readonly logger = new Logger(PassportUserController.name);
  assertObservers = new Map<string, Subject<any>>();

  setAssertObservers(id) {
    const subject = new Subject();
    this.assertObservers.set(id, subject);
    return subject;
  }

  deleteAssertObservers(id) {
    this.assertObservers.delete(id);
  }

  userToken = new Map<string, any>();
  refreshTokenMap = new Map<string, any>();

  setUserToken(id, token) {
    this.userToken.set(id, token);
  }

  deleteUserToken(id) {
    this.userToken.delete(id);
  }

  setRefreshToken(id, token) {
    this.refreshTokenMap.set(id, token);
  }

  deleteRefreshToken(id) {
    this.refreshTokenMap.delete(id);
  }

  setRefreshTokenCookie(res: any, token: string) {
    for (const options of this.userService.getCookieOptions()) {
      res.cookie("refreshToken", token, options);
    }
  }

  stateReqs = new Map<string, any>();

  constructor(
    private userService: UserService,
    @Inject(USER_REPOSITORY) private users: UserRepository,
    @Inject(STRATEGY_REPOSITORY) private strategyRepository: StrategyRepository,
    private authFactor: AuthFactor,
    @Inject(STRATEGIES) private strategyTypes: StrategyTypeServices,
    @Inject(COLLECTION_QUERY) private queries: CollectionQueryFacade,
    @Optional() private commander: ClassCommander,
    private passwordlessLoginService: PasswordlessLoginService
  ) {
    if (this.commander) {
      this.commander.register(
        this,
        [
          this.startLoginWithState,
          this.completeLoginWithState,
          this.setUserToken,
          this.deleteUserToken,
          this.setRefreshToken,
          this.deleteRefreshToken,
          this.setAssertObservers,
          this.deleteAssertObservers
        ],
        CommandType.SYNC
      );
    }
  }

  async getUser(username: string, password: string) {
    const user = await this.userService.login(username, password);
    if (!user) {
      throw new UnauthorizedException("Username or password was incorrect.");
    }
    return user;
  }

  async startLoginWithState(state: string, expires: number) {
    let user: User;

    if (!this.assertObservers.has(state)) {
      throw new BadRequestException("Authentication has failed due to invalid state.");
    }
    const observer = this.assertObservers.get(state);

    const {
      user: userData,
      attributes = {},
      email,
      strategy
    } = await observer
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

    const username = userData
      ? userData.upn || userData.id || userData.name_id || userData.email
      : undefined;

    if (!username) {
      throw new BadRequestException(
        "Response should include at least one of these values: upn, name_id, email, id."
      );
    }

    const attributeEntries = Object.entries(this.userService.encryptAttributes(attributes));

    user = await this.users.findByUsername(username);

    if (!user) {
      user = await this.users.insert({
        username: username,
        password: undefined,
        policies: [],
        lastPasswords: [],
        failedAttempts: [],
        lastLogin: undefined,
        signUpStrategy: withId({title: strategy.title, type: strategy.type}, idOf(strategy)),
        ...(attributeEntries.length ? {attributes: Object.fromEntries(attributeEntries)} : {})
      });
    } else if (attributeEntries.length) {
      user = await this.users.setAttributes(idOf(user), Object.fromEntries(attributeEntries));

      if (!user) {
        throw new UnauthorizedException("User does not exist.");
      }
    }

    if (email && !user.email) {
      user = await this.attachVerifiedEmail(user, email);
    }

    await this.completeLoginWithState(state, user, expires);
  }

  private async attachVerifiedEmail(user: User, email: string) {
    try {
      const attached = await this.userService.setVerifiedEmail(idOf(user), email);
      return attached ? ((await this.users.findById(idOf(user))) ?? user) : user;
    } catch (error) {
      this.logger.warn(
        `Could not store the verified email of the user: ${error?.message ?? error}`
      );
      return user;
    }
  }

  async completeLoginWithState(state: string, user: User, expires: number) {
    const res = this.stateReqs.get(state);
    this.stateReqs.delete(state);
    if (!res || res.headersSent) {
      return;
    }

    const {tokenSchema, refreshTokenSchema, factorRes} = await this.signUser(user, expires);

    if (factorRes) {
      return res.status(200).json(factorRes);
    }

    this.setRefreshTokenCookie(res, refreshTokenSchema.token);
    res.status(200).json(tokenSchema);
  }

  async signUser(user: User, expiresIn: number) {
    const lastLogin = new Date();
    const tokenSchema = this.userService.sign({...user, lastLogin}, expiresIn);
    const refreshTokenSchema = await this.userService.signRefreshToken(user);

    const id = idOf(user).toString();
    // Enforce 2FA from the persisted record, not the in-memory AuthFactor map: that map is
    // per-replica and only synced opportunistically, so a replica that missed the registration
    // broadcast would otherwise skip the challenge and let the user bypass 2FA.
    if (user.authFactor) {
      if (!this.authFactor.hasFactor(id)) {
        this.authFactor.register(id, user.authFactor);
      }

      this.setUserToken(id, tokenSchema);
      this.setRefreshToken(id, refreshTokenSchema);

      setTimeout(() => {
        this.deleteUserToken(id);
        this.deleteRefreshToken(id);
      }, this.SESSION_TIMEOUT_MS);

      const challenge = await this.authFactor.start(id);
      const factorRes = {
        challenge,
        answerUrl: `passport/login/${idOf(user)}/factor-authentication`
      };
      return {factorRes};
    } else {
      await this.userService.recordLogin(idOf(user), lastLogin);
      return {tokenSchema, refreshTokenSchema};
    }
  }

  async _login(username: string, password: string, state: string, expires: number, res) {
    const catchError = e => {
      if (!res.headersSent) {
        res.status(e.status || 500).json(e.response || e);
      }
    };

    if (state) {
      this.stateReqs.set(state, res);
      setTimeout(() => this.stateReqs.delete(state), this.SESSION_TIMEOUT_MS);

      this.startLoginWithState(state, expires).catch(catchError);

      return;
    }

    const user = await this.getUser(username, password).catch(catchError);
    if (!user) {
      return;
    }

    const loginResult = await this.signUser(user, expires).catch(catchError);
    if (!loginResult) {
      return;
    }

    const {refreshTokenSchema, factorRes, tokenSchema} = loginResult;
    if (factorRes) {
      return res.status(200).json(factorRes);
    }

    this.setRefreshTokenCookie(res, refreshTokenSchema.token);
    return res.status(200).json(tokenSchema);
  }

  @Get("login")
  @UseGuards(RateLimitGuard("login"))
  async login(
    @Query("username") username: string,
    @Query("password") password: string,
    @Query("state") state: string,
    @Req() req: any,
    @Next() next,
    @Query("expires", NUMBER) expires?: number
  ) {
    req.res.append(
      "Warning",
      `299 "Login with 'GET' method has been deprecated. Use 'POST' instead."`
    );
    this._login(username, password, state, expires, req.res);
  }

  @Post("login")
  @UseGuards(RateLimitGuard("login"))
  async loginWithPost(
    @Body(Schema.validate("http://spica.internal/login"))
    {username, password, expires, state}: LoginCredentials,
    @Res() res: any,
    @Next() next
  ) {
    this._login(username, password, state, expires, res);
  }

  @Post("user/passwordless-login/verify")
  @UseGuards(RateLimitGuard("login"))
  async verifyPasswordlessLogin(
    @Body(Schema.validate("http://spica.internal/passport/passwordless-login-verify"))
    body: {token?: string; username?: string; code?: string; provider?: "email" | "phone"},
    @Res() res: any
  ) {
    const user = body.token
      ? await this.passwordlessLoginService.verifyMagicLink(body.token)
      : await this.passwordlessLoginService.verify(body.username, body.code, body.provider);
    const {tokenSchema, refreshTokenSchema, factorRes} = await this.signUser(user, undefined);

    if (factorRes) {
      return res.status(200).json(factorRes);
    }

    this.setRefreshTokenCookie(res, refreshTokenSchema.token);
    return res.status(201).json(tokenSchema);
  }

  @Post("login/:id/factor-authentication")
  async authenticateWithFactor(@Param("id") id: string, @Body() body, @Res() res) {
    const hasFactor = this.authFactor.hasFactor(id);
    const token = this.userToken.get(id);

    if (!hasFactor || !token) {
      throw new BadRequestException("Login with credentials session is not started or timeouted.");
    }

    if (Object.keys(body).indexOf("answer") == -1) {
      throw new BadRequestException("Body should include 'answer'.");
    }

    const {answer} = body;

    const isAuthenticated = await this.authFactor.authenticate(id, answer).catch(e => {
      this.deleteUserToken(id);
      this.deleteRefreshToken(id);
      throw new BadRequestException(serializeError(e));
    });

    if (!isAuthenticated) {
      this.deleteUserToken(id);
      this.deleteRefreshToken(id);

      throw new UnauthorizedException();
    }

    const refreshTokenSchema = this.refreshTokenMap.get(id);
    await this.userService.recordLogin(ids().forCollection("user").parse(id), new Date());
    this.setRefreshTokenCookie(res, refreshTokenSchema.token);
    return res.status(200).json(this.userToken.get(id));
  }

  @Post("user/session/refresh")
  @UseGuards(RateLimitGuard("refreshToken"))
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
      tokenSchema = await this.userService.refreshToken(accessToken, refreshToken);
    } catch (error) {
      throw new BadRequestException(serializeError(error));
    }
    res.status(200).json(tokenSchema);
  }

  @Post("user/session/logout")
  @UseGuards(RateLimitGuard("refreshToken"))
  async logout(@Req() req: any, @Res() res: any, @Body() body?: {all?: boolean}) {
    const {refreshToken} = req.cookies || {};

    if (!refreshToken) {
      throw new UnauthorizedException("Refresh token does not exist.");
    }

    if (body?.all !== undefined && typeof body.all != "boolean") {
      throw new BadRequestException("all must be a boolean.");
    }

    await this.userService.revokeSession(refreshToken, !!body?.all);

    for (const {maxAge, ...options} of this.userService.getCookieOptions()) {
      res.clearCookie("refreshToken", options);
    }
    res.status(204).send();
  }

  @Get("user/strategies")
  async strategies() {
    return this.queries.find(STRATEGY_COLLECTION, {
      where: {type: {eq: "oauth"}},
      fields: {options: 0}
    });
  }

  @Get("user/strategy/:id/url")
  async getUrl(@Param("id", ID(STRATEGY_COLLECTION)) id: Id) {
    const strategy = await this.strategyRepository.findById(id);

    if (!strategy) {
      throw new BadRequestException("Strategy does not exist.");
    }

    if (strategy.type !== "oauth") {
      throw new BadRequestException("Strategy type is not supported for users.");
    }

    const service = this.strategyTypes.find(strategy.type, strategy.options.idp);

    const login = await service.getLoginUrl(strategy);

    if (!login) {
      throw new InternalServerErrorException("Cannot generate login url.");
    }

    this.setAssertObservers(login.state);

    return login;
  }

  @All("user/strategy/:id/complete")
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

    if (strategy.type !== "oauth") {
      throw new BadRequestException("Strategy type is not supported for users.");
    }

    const service = this.strategyTypes.find(strategy.type, strategy.options.idp);

    const observer = this.assertObservers.get(stateId);

    return service
      .assert(strategy, body, code)
      .then(result =>
        observer.next({
          ...result,
          strategy: withId({title: strategy.title, type: strategy.type}, idOf(strategy))
        })
      )
      .catch(e => {
        observer.error(e.toString());
      });
  }
}
