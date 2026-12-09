import {Test, TestingModule} from "@nestjs/testing";
import {clearStorage, contractSuite} from "@spica-server/database-testing";
import {CoreTestingModule, Request} from "@spica-server/core-testing";
import {PassportModule} from "@spica-server/passport";
import {INestApplication} from "@nestjs/common";
import {SchemaModule} from "@spica-server/core-schema";
import {DATE_TIME, OBJECT_ID} from "@spica-server/core-schema";
import {PreferenceTestingModule} from "@spica-server/preference-testing";
import {ConfigModule} from "@spica-server/config";
import {idOf} from "@spica-server/data";

contractSuite("User provider verification access", engine => {
  let module: TestingModule;
  let app: INestApplication;
  let req: Request;
  let user1: any;
  let user2: any;
  let user1Token: string;
  let adminToken: string;

  beforeAll(async () => {
    module = await Test.createTestingModule({
      imports: [
        SchemaModule.forRoot({
          formats: [OBJECT_ID, DATE_TIME]
        }),
        engine.module(),
        PreferenceTestingModule,
        CoreTestingModule,
        ConfigModule.forRoot(),
        PassportModule.forRoot({
          publicUrl: "http://localhost:3000",
          samlCertificateTTL: 604800,
          defaultStrategy: "IDENTITY",
          apikeyRealtime: false,
          refreshTokenRealtime: false,
          policyRealtime: false,
          identityOptions: {
            expiresIn: 60000,
            maxExpiresIn: 60000,
            issuer: "spica",
            secretOrKey: "spica",
            audience: "spica",
            defaultIdentityIdentifier: "spica",
            defaultIdentityPassword: "spica",
            defaultIdentityPolicies: ["UserFullAccess", "IdentityFullAccess", "PolicyFullAccess"],
            blockingOptions: {
              blockDurationMinutes: 0,
              failedAttemptLimit: 0
            },
            refreshTokenExpiresIn: 60000,
            refreshTokenHashSecret: "refresh_token_hash_secret",
            passwordHistoryLimit: 0,
            identityRealtime: false
          },
          userOptions: {
            expiresIn: 60000,
            maxExpiresIn: 60000,
            issuer: "spica",
            secretOrKey: "spica",
            audience: "spica",
            blockingOptions: {
              blockDurationMinutes: 0,
              failedAttemptLimit: 0
            },
            refreshTokenExpiresIn: 60000,
            refreshTokenHashSecret: "refresh_token_hash_secret",
            passwordHistoryLimit: 0,
            userRealtime: false
          }
        })
      ]
    }).compile();

    app = module.createNestApplication();
    req = module.get(Request);

    await app.listen(req.socket);

    await new Promise(resolve => setTimeout(resolve, 3000));

    adminToken = await req
      .post("/passport/identify", {
        identifier: "spica",
        password: "spica"
      })
      .then(res => res.body.token);
  });

  beforeEach(async () => {
    const [res1, res2] = await Promise.all([
      req.post(
        "/passport/user",
        {
          username: "user1",
          password: "password1"
        },
        {
          Authorization: `IDENTITY ${adminToken}`
        }
      ),
      req.post(
        "/passport/user",
        {
          username: "user2",
          password: "password2"
        },
        {
          Authorization: `IDENTITY ${adminToken}`
        }
      )
    ]);

    user1 = res1.body;
    user2 = res2.body;

    const loginRes = await req.post(
      "/passport/login",
      {
        username: "user1",
        password: "password1"
      },
      {
        Authorization: `IDENTITY ${adminToken}`
      }
    );

    user1Token = loginRes.body.token;
  });

  afterAll(() => app.close());

  afterEach(async () => {
    await clearStorage(engine, module, {mongodb: ["user"], postgresql: ["users"]});
  });

  describe("provider verification endpoints", () => {
    const body = {value: "a@b.com", provider: "email", strategy: "Otp", purpose: "verify"};
    const endpoints = ["start-provider-verification", "verify-provider"];

    it.each(endpoints)("should not deny a user calling %s on their own account", async path => {
      const res = await req.post(`/passport/user/${idOf(user1)}/${path}`, body, {
        Authorization: `USER ${user1Token}`
      });

      expect(res.statusCode).not.toEqual(401);
      expect(res.statusCode).not.toEqual(403);
    });

    it.each(endpoints)("should deny a user calling %s on another account", async path => {
      const res = await req.post(`/passport/user/${idOf(user2)}/${path}`, body, {
        Authorization: `USER ${user1Token}`
      });

      expect(res.statusCode).toEqual(403);
    });
  });
});
