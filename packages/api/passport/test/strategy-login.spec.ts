import {INestApplication} from "@nestjs/common";
import {Test, TestingModule} from "@nestjs/testing";
import {ConfigModule} from "@spica-server/config";
import {DATE_TIME, OBJECT_ID, SchemaModule} from "@spica-server/core-schema";
import {CoreTestingModule, Request} from "@spica-server/core-testing";
import {idOf} from "@spica-server/data";
import {contractSuite} from "@spica-server/database-testing";
import {
  STRATEGIES,
  STRATEGY_LOGIN_REPOSITORY,
  STRATEGY_REPOSITORY,
  StrategyLoginRepository
} from "@spica-server/interface-passport";
import {USER_REPOSITORY, UserRepository} from "@spica-server/interface-passport-user";
import {MailerModule, MailerService} from "@spica-server/mailer";
import {PassportModule} from "@spica-server/passport";
import {UserConfigService} from "@spica-server/passport-user";
import {PreferenceTestingModule} from "@spica-server/preference-testing";
import speakeasy from "speakeasy";

const REDIRECT_URL = "http://app/callback";

const grantOf = (response: {headers: any}): Record<string, string> =>
  Object.fromEntries(new URLSearchParams(new URL(response.headers.location).hash.slice(1)));

contractSuite("strategy login", engine => {
  let module: TestingModule;
  let app: INestApplication;
  let req: Request;
  let users: UserRepository;
  let strategyId: string;

  const tokenOptions = {
    expiresIn: 60_000,
    maxExpiresIn: 60_000,
    issuer: "spica",
    audience: "spica",
    secretOrKey: "spica",
    blockingOptions: {failedAttemptLimit: 3, blockDurationMinutes: 10},
    refreshTokenExpiresIn: 60 * 60,
    refreshTokenHashSecret: "strategy_login_refresh_token_hash_secret",
    passwordHistoryLimit: 0
  };

  beforeEach(async () => {
    module = await Test.createTestingModule({
      imports: [
        SchemaModule.forRoot({formats: [OBJECT_ID, DATE_TIME]}),
        engine.module(),
        ConfigModule.forRoot(),
        MailerModule.forRoot({host: "test", port: 587, secure: false}),
        PassportModule.forRoot({
          publicUrl: "http://insteadof/api",
          identityLoginRedirectUrls: [],
          samlCertificateTTL: 60_000,
          defaultStrategy: "IDENTITY",
          apikeyRealtime: false,
          policyRealtime: false,
          refreshTokenRealtime: false,
          userOptions: {
            ...tokenOptions,
            userRealtime: false,
            providerEncryptionSecret: "3fe2e8060da06c70906096b43db6de11",
            providerHashSecret: "3fe2e8060da06c70906096b43db6de11",
            verificationHashSecret: "3fe2e8060da06c70906096b43db6de11",
            verificationCodeExpiresIn: 300
          },
          identityOptions: {...tokenOptions, identityRealtime: false}
        }),
        PreferenceTestingModule,
        CoreTestingModule
      ]
    })
      .overrideProvider(MailerService)
      .useValue({sendMail: jest.fn()})
      .compile();

    req = module.get(Request);
    users = module.get(USER_REPOSITORY);
    app = module.createNestApplication();
    await app.listen(req.socket);
    await module
      .get(UserConfigService, {strict: false})
      .updateLoginRedirectUrls([{url: REDIRECT_URL}]);

    const service = module.get(STRATEGIES, {strict: false}).find("oauth", "github");
    service.sendRequest = async (details: any) => {
      if (details.base_url.endsWith("access_token")) {
        return {access_token: "token"};
      }
      return details.base_url.endsWith("/emails") ? [] : {id: "victim"};
    };
    const strategy = await module.get(STRATEGY_REPOSITORY, {strict: false}).insert(
      service.prepareToInsert({
        icon: "github",
        options: {idp: "github", client_id: "id", client_secret: "secret"}
      })
    );
    strategyId = idOf(strategy).toString();
  });

  afterEach(() => app.close());

  const url = (redirect_url = REDIRECT_URL) =>
    req.get(`/passport/user/strategy/${strategyId}/url`, {redirect_url});

  const complete = (state: string, params: object = {code: "provider-code"}) =>
    req.get(`/passport/user/strategy/${strategyId}/complete`, {state, ...params});

  const redeem = (body: object) => req.post("/passport/login", body);

  const signIn = async () => {
    const {body} = await url();
    const {code, state} = grantOf(await complete(body.state));
    return {state, code, secret: body.secret};
  };

  it("should not give the session to a client that only started the login", async () => {
    const {body} = await url();

    const completed = await complete(body.state);
    const attacker = await redeem({state: body.state, secret: body.secret});

    expect(completed.headers["set-cookie"]).toBeUndefined();
    expect(attacker.statusCode).toBe(400);
    expect(attacker.body.token).toBeUndefined();
  });

  it("should send the code to the redirect url only", async () => {
    const {body} = await url();

    const completed = await complete(body.state);

    expect(completed.statusCode).toBe(303);
    expect(completed.headers.location.startsWith(`${REDIRECT_URL}#`)).toBe(true);
    expect(completed.headers.location).not.toContain(body.secret);
    expect(completed.headers["referrer-policy"]).toBe("no-referrer");
  });

  it("should not sign in with the code of another login", async () => {
    const attacker = (await url()).body;
    const victim = await signIn();

    const response = await redeem({...victim, state: attacker.state, secret: attacker.secret});

    expect(response.statusCode).toBe(401);
  });

  it("should reject a wrong secret without spending the code", async () => {
    const grant = await signIn();

    expect((await redeem({...grant, secret: "wrong"})).statusCode).toBe(401);
    expect((await redeem(grant)).statusCode).toBe(200);
  });

  it("should use a code only once, even for concurrent requests", async () => {
    const grant = await signIn();

    const responses = await Promise.all([redeem(grant), redeem(grant), redeem(grant)]);

    expect(responses.map(r => r.statusCode).sort()).toEqual([200, 401, 401]);
  });

  it("should reject an expired code", async () => {
    const grant = await signIn();
    const now = Date.now();
    jest.spyOn(Date, "now").mockReturnValue(now + 61_000);

    const response = await redeem(grant);
    jest.restoreAllMocks();

    expect(response.statusCode).toBe(401);
  });

  it("should complete a state only once", async () => {
    const {body} = await url();
    await complete(body.state);

    expect((await complete(body.state)).statusCode).toBe(400);
  });

  it("should reject an unknown state without redirecting", async () => {
    const response = await complete("unknown");

    expect(response.statusCode).toBe(400);
    expect(response.headers.location).toBeUndefined();
  });

  it("should not complete a user login through the identity endpoint", async () => {
    const {body} = await url();

    const response = await req.get(`/passport/identity/strategy/${strategyId}/complete`, {
      state: body.state,
      code: "provider-code"
    });

    expect(response.statusCode).toBe(400);
  });

  it("should not redeem a user login as an identity", async () => {
    const response = await req.post("/passport/identify", await signIn());

    expect(response.statusCode).toBe(401);
  });

  it("should report a failed provider step to the redirect url", async () => {
    jest
      .spyOn(module.get(STRATEGIES, {strict: false}).find("oauth", "github"), "assert")
      .mockRejectedValue(new Error("denied"));
    const {body} = await url();

    const completed = await complete(body.state, {error: "access_denied"});

    expect(completed.statusCode).toBe(303);
    expect(grantOf(completed)).toEqual({error: "authentication_failed", state: body.state});
  });

  it("should accept only listed redirect urls", async () => {
    for (const redirectUrl of [undefined, "http://evil/callback", `${REDIRECT_URL}/other`]) {
      const response = await req.get(
        `/passport/user/strategy/${strategyId}/url`,
        redirectUrl ? {redirect_url: redirectUrl} : {}
      );
      expect(response.statusCode).toBe(400);
    }
  });

  it("should not accept a state on the deprecated get login", async () => {
    const {state} = await signIn();

    const response = await req.get("/passport/login", {state});

    expect(response.statusCode).toBe(400);
  });

  it("should still ask for the second factor", async () => {
    await signIn().then(redeem);
    const user = await users.findByUsername("victim");
    await users.setAuthFactor(idOf(user), {
      type: "totp",
      secret: speakeasy.generateSecret().base32,
      config: {}
    });

    const response = await redeem(await signIn());

    expect(response.body.token).toBeUndefined();
    expect(response.body.answerUrl).toBeDefined();
    expect(response.headers["set-cookie"]).toBeUndefined();
  });

  it("should not sign in a banned user", async () => {
    await signIn().then(redeem);
    const user = await users.findByUsername("victim");
    await users.updateById(idOf(user), {bannedUntil: new Date(Date.now() + 60_000)});

    const response = await redeem(await signIn());

    expect(response.statusCode).toBe(401);
  });

  it("should keep the pending login in the database for other replicas", async () => {
    const {body} = await url();
    const logins = module.get<StrategyLoginRepository>(STRATEGY_LOGIN_REPOSITORY, {strict: false});

    const stored = await logins.claim({
      state: body.state,
      strategy: strategyId,
      subject: "user"
    });

    expect(stored.redirectUrl).toBe(REDIRECT_URL);
    expect(stored.secret).not.toBe(body.secret);
  });
});
