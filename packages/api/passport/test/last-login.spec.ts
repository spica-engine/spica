import {INestApplication} from "@nestjs/common";
import {Test, TestingModule} from "@nestjs/testing";
import {ConfigModule} from "@spica-server/config";
import {DATE_TIME, OBJECT_ID, SchemaModule} from "@spica-server/core-schema";
import {CoreTestingModule, Request} from "@spica-server/core-testing";
import {idOf, withId} from "@spica-server/data";
import {contractSuite} from "@spica-server/database-testing";
import {MailerModule, MailerService} from "@spica-server/mailer";
import {IDENTITY_REPOSITORY, IdentityRepository} from "@spica-server/interface-passport-identity";
import {IdentityService} from "@spica-server/passport-identity";
import {USER_REPOSITORY, UserRepository} from "@spica-server/interface-passport-user";
import {PassportModule} from "@spica-server/passport";
import {UserConfigService, UserService} from "@spica-server/passport-user";
import {PreferenceTestingModule} from "@spica-server/preference-testing";
import speakeasy from "speakeasy";
import {PassportUserController} from "../src/passport.user.controller";

const EXPIRES_IN = 60_000;
const SECRET = speakeasy.generateSecret().base32;
const FACTOR = {type: "totp", secret: SECRET, config: {}};

contractSuite("passport last login", engine => {
  let module: TestingModule;
  let app: INestApplication;
  let req: Request;
  let users: UserRepository;
  let code: string;

  const sendMail = jest.fn(options => {
    code = options.text.match(/is: (\d{6})/)[1];
    return Promise.resolve({accepted: [options.to], rejected: [], messageId: "id"});
  });

  const blocking = {failedAttemptLimit: 3, blockDurationMinutes: 10};
  const tokenOptions = {
    expiresIn: EXPIRES_IN,
    maxExpiresIn: EXPIRES_IN,
    issuer: "spica",
    audience: "spica",
    secretOrKey: "spica",
    blockingOptions: blocking,
    refreshTokenExpiresIn: 60 * 60 * 24,
    refreshTokenHashSecret: "last_login_refresh_token_hash_secret",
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
          samlCertificateTTL: EXPIRES_IN,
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
      .useValue({sendMail})
      .compile();

    req = module.get(Request);
    users = module.get(USER_REPOSITORY);
    app = module.createNestApplication();
    await app.listen(req.socket);
  });

  afterEach(() => app.close());

  async function insertUser(fields: object = {}) {
    const userService = module.get(UserService);
    await userService.default({
      username: "reader",
      password: "password",
      policies: [],
      lastPasswords: [],
      failedAttempts: [],
      email: userService.encryptField("reader@spica.internal"),
      email_verified_at: new Date(),
      ...fields
    } as any);
    return users.findByUsername("reader");
  }

  const lastLogin = async () => (await users.findByUsername("reader")).lastLogin;

  const login = () => req.post("/passport/login", {username: "reader", password: "password"});

  const passwordlessLogin = async () => {
    const config = module.get(UserConfigService);
    await config.set({verificationProcessMaxAttempt: 5});
    await config.updatePasswordlessLoginConfig({
      passwordlessLoginProvider: [{provider: "email", strategy: "Otp"}]
    });
    await config.updateProviderVerificationConfig([{provider: "email", strategy: "Otp"}]);
    await req.post("/passport/user/passwordless-login/start", {
      username: "reader",
      provider: "email"
    });
    return req.post("/passport/user/passwordless-login/verify", {
      username: "reader",
      code,
      provider: "email"
    });
  };

  const answerFactor = (answerUrl: string, answer: string) => req.post(`/${answerUrl}`, {answer});

  const totp = () => speakeasy.totp({secret: SECRET, encoding: "base32"});

  const completeExternalLogin = async () => {
    const controller = module.get(PassportUserController, {strict: false});
    const res = {
      headersSent: false,
      cookie: jest.fn(),
      status: jest.fn().mockReturnThis(),
      json: jest.fn()
    };
    controller.stateReqs.set("state", res);
    await controller.completeLoginWithState(
      "state",
      await users.findByUsername("reader"),
      undefined
    );
    return res.json.mock.calls[0][0];
  };

  const grants = [
    {name: "password", grant: async () => (await login()).body},
    {name: "passwordless", grant: async () => (await passwordlessLogin()).body},
    {name: "external strategy", grant: completeExternalLogin}
  ];

  describe.each(grants)("$name login", ({grant}) => {
    it("should record the last login", async () => {
      await insertUser();
      const before = Date.now();

      const body = await grant();

      expect(body.token).toEqual(expect.any(String));
      expect((await lastLogin()).getTime()).toBeGreaterThanOrEqual(before);
    });

    it("should record the last login only after the second factor passes", async () => {
      const user = await insertUser();
      await users.setAuthFactor(idOf(user), FACTOR);

      const challenge = await grant();

      expect(challenge.token).toBeUndefined();
      expect(challenge.answerUrl).toBe(`passport/login/${idOf(user)}/factor-authentication`);
      expect(await lastLogin()).toBeFalsy();

      const response = await answerFactor(challenge.answerUrl, totp());

      expect(response.body.token).toEqual(expect.any(String));
      expect(await lastLogin()).toBeInstanceOf(Date);
    });
  });

  it("should surface a failed session grant to the strategy login request", async () => {
    await insertUser();
    const controller = module.get(PassportUserController, {strict: false});
    jest.spyOn(module.get(UserService), "recordLogin").mockRejectedValue(new Error("write failed"));
    controller.setAssertObservers("state");
    controller.stateReqs.set("state", {headersSent: false});

    const login = controller.startLoginWithState("state", undefined);
    controller.assertObservers.get("state").next({
      user: {id: "reader"},
      strategy: withId({title: "oauth", type: "oauth"}, "strategy")
    });

    await expect(login).rejects.toThrow("write failed");
  });

  it("should not record the last login when the second factor fails", async () => {
    const user = await insertUser();
    await users.setAuthFactor(idOf(user), FACTOR);
    const {body} = await login();

    const response = await answerFactor(body.answerUrl, "000000x");

    expect(response.statusCode).toBe(401);
    expect(await lastLogin()).toBeFalsy();
  });

  it("should record the last login of an identity only after the second factor passes", async () => {
    const identities = module.get<IdentityRepository>(IDENTITY_REPOSITORY);
    await module.get(IdentityService).default({
      identifier: "member",
      password: "password",
      policies: [],
      lastPasswords: [],
      failedAttempts: []
    } as any);
    const identity = await identities.findByIdentifier("member");
    const identify = () =>
      req.post("/passport/identify", {identifier: "member", password: "password"});

    await identify();
    expect((await identities.findByIdentifier("member")).lastLogin).toBeInstanceOf(Date);

    await identities.updateById(idOf(identity), {lastLogin: null, authFactor: FACTOR} as any);
    const {body} = await identify();
    expect((await identities.findByIdentifier("member")).lastLogin).toBeFalsy();

    await answerFactor(body.answerUrl, totp());
    expect((await identities.findByIdentifier("member")).lastLogin).toBeInstanceOf(Date);
  });
});
