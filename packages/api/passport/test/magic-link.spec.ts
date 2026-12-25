import {INestApplication} from "@nestjs/common";
import {Test, TestingModule} from "@nestjs/testing";
import {ConfigModule} from "@spica-server/config";
import {DATE_TIME, OBJECT_ID, SchemaModule} from "@spica-server/core-schema";
import {CoreTestingModule, Request} from "@spica-server/core-testing";
import {idOf} from "@spica-server/data";
import {contractSuite} from "@spica-server/database-testing";
import {MailerModule, MailerService} from "@spica-server/mailer";
import {USER_REPOSITORY, UserRepository} from "@spica-server/interface-passport-user";
import {PassportModule} from "@spica-server/passport";
import {UserConfigService, UserService} from "@spica-server/passport-user";
import {ProviderVerificationService} from "@spica-server/passport-user/src/services/provider.verification.service";
import {PreferenceTestingModule} from "@spica-server/preference-testing";
import speakeasy from "speakeasy";

const EXPIRES_IN = 60_000;
const SECRET = speakeasy.generateSecret().base32;
const FACTOR = {type: "totp", secret: SECRET, config: {}};

contractSuite("passport magic link", engine => {
  let module: TestingModule;
  let app: INestApplication;
  let req: Request;
  let users: UserRepository;
  let token: string;
  let link: string;
  let text: string;

  const sendMail = jest.fn(options => {
    text = options.text;
    link = text.match(/https:\S+/)[0];
    token = new URL(link).searchParams.get("token");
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
    sendMail.mockClear();
    module = await Test.createTestingModule({
      imports: [
        SchemaModule.forRoot({formats: [OBJECT_ID, DATE_TIME]}),
        engine.module(),
        ConfigModule.forRoot(),
        MailerModule.forRoot({host: "test", port: 587, secure: false}),
        PassportModule.forRoot({
          publicUrl: "https://insteadof/api",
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

  const url = (page: string) => `https://app.example.com/${page}`;

  async function configure(urls = true) {
    const config = module.get(UserConfigService);
    const provider = (page: string) => ({
      provider: "email" as const,
      strategy: "MagicLink" as const,
      ...(urls ? {url: url(page)} : {})
    });
    await config.set({verificationProcessMaxAttempt: 10});
    await config.updateProviderVerificationConfig([provider("verify")]);
    await config.updatePasswordlessLoginConfig({
      passwordlessLoginProvider: [provider("login")]
    });
    await config.updateResetPasswordConfig([provider("reset")]);
  }

  const start = (path: string) =>
    req.post(`/passport/user/${path}/start`, {username: "reader", provider: "email"});

  const completeLogin = (value = token) =>
    req.post("/passport/user/passwordless-login/verify", {token: value});

  const completeReset = (value = token) =>
    req.post("/passport/user/forgot-password/verify", {token: value, newPassword: "newPassword1"});

  const completeVerification = (value = token) =>
    req.post("/passport/user/verify-magic-link", {token: value});

  async function startVerification() {
    const user = await users.findByUsername("reader");
    await module
      .get(ProviderVerificationService, {strict: false})
      .startCredentialsVerification(
        idOf(user),
        "new@spica.internal",
        "MagicLink",
        "email",
        "verification"
      );
  }

  beforeEach(async () => {
    await insertUser();
    await configure();
  });

  it("should log in with the token of a link pointing to the app", async () => {
    await start("passwordless-login");

    expect(link).toBe(`${url("login")}?token=${token}`);
    expect(text).toContain("Sign in by clicking this link");

    const response = await completeLogin();

    expect(response.statusCode).toBe(201);
    expect(response.body.token).toEqual(expect.any(String));
    expect(response.headers["set-cookie"]).toBeDefined();
    expect((await completeLogin()).statusCode).toBe(400);
  });

  it("should ask for the second factor", async () => {
    const user = await users.findByUsername("reader");
    await users.setAuthFactor(idOf(user), FACTOR);
    await start("passwordless-login");

    const {body} = await completeLogin();

    expect(body.token).toBeUndefined();
    expect(body.answerUrl).toBe(`passport/login/${idOf(user)}/factor-authentication`);
  });

  it("should not log in a banned user", async () => {
    await start("passwordless-login");
    const user = await users.findByUsername("reader");
    await users.setFields(idOf(user), {bannedUntil: new Date(Date.now() + 60_000)});

    const response = await completeLogin();

    expect(response.statusCode).toBeGreaterThanOrEqual(400);
    expect(response.body.token).toBeUndefined();
  });

  it("should reset the password with the token once", async () => {
    await start("forgot-password");

    expect(link).toBe(`${url("reset")}?token=${token}`);
    expect((await completeReset()).statusCode).toBe(201);
    expect((await completeReset()).statusCode).toBe(400);

    const login = await req.post("/passport/login", {
      username: "reader",
      password: "newPassword1"
    });
    expect(login.body.token).toEqual(expect.any(String));
  });

  it("should verify an address with the token", async () => {
    await startVerification();

    expect(link).toBe(`${url("verify")}?token=${token}`);

    const response = await completeVerification();

    expect(response.statusCode).toBe(200);
    expect(response.body.destination).toBe("new@spica.internal");
  });

  it("should not verify anything when a link of an app page is opened on the API", async () => {
    await startVerification();

    const response = await req.get("/passport/user/verify-magic-link", {token});

    expect(response.statusCode).toBe(400);
    expect((await completeVerification()).statusCode).toBe(200);
  });

  it("should verify by opening the link when the app has no page", async () => {
    await configure(false);
    await startVerification();

    expect(link).toBe(`https://insteadof/api/passport/user/verify-magic-link?token=${token}`);

    const response = await req.get("/passport/user/verify-magic-link", {token});

    expect(response.statusCode).toBe(200);
    expect(response.body.destination).toBe("new@spica.internal");
  });

  it("should accept a token only for the purpose it was sent for", async () => {
    await startVerification();

    expect((await completeLogin()).statusCode).toBe(400);
    expect((await completeReset()).statusCode).toBe(400);
    expect((await completeVerification()).statusCode).toBe(200);

    await start("passwordless-login");

    expect((await completeReset()).statusCode).toBe(400);
    expect((await completeVerification()).statusCode).toBe(400);
    expect((await completeLogin()).statusCode).toBe(201);
  });

  it("should reject a tampered token", async () => {
    for (const complete of [completeLogin, completeReset, completeVerification]) {
      expect((await complete("dGFtcGVyZWQ")).statusCode).toBe(400);
    }
  });

  it("should reject a token sent along with code fields", async () => {
    await start("passwordless-login");

    const response = await req.post("/passport/user/passwordless-login/verify", {
      token,
      username: "reader"
    });

    expect(response.statusCode).toBe(400);
  });

  it("should not send a link that grants access without the page of the app", async () => {
    await configure(false);

    for (const path of ["passwordless-login", "forgot-password"]) {
      const response = await start(path);

      expect(response.statusCode).toBe(400);
      expect(response.body.message).toContain("Set a valid `url`");
    }
    expect(sendMail).not.toHaveBeenCalled();
  });
});
