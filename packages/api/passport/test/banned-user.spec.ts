import {Test, TestingModule} from "@nestjs/testing";
import {contractSuite} from "@spica-server/database-testing";
import {CoreTestingModule, Request} from "@spica-server/core-testing";
import {PassportModule} from "@spica-server/passport";
import {INestApplication} from "@nestjs/common";
import {SchemaModule} from "@spica-server/core-schema";
import {OBJECT_ID, DATE_TIME} from "@spica-server/core-schema";
import {PreferenceTestingModule} from "@spica-server/preference-testing";
import {Config} from "twilio/lib/twiml/VoiceResponse";
import {ConfigModule} from "@spica-server/config";
import {idOf} from "@spica-server/data";

contractSuite("User Ban Logic", engine => {
  let module: TestingModule;
  let app: INestApplication;
  let req: Request;
  let testUserId: string;
  let identityToken: string;
  let userToken: string;
  const EXPIRES_IN = 60_000;

  const setupFakeTimers = () => {
    const now = new Date();
    jest.useFakeTimers({
      now: now.getTime(),
      doNotFake: ["nextTick", "setImmediate", "queueMicrotask", "performance", "hrtime"]
    });
    return now;
  };

  beforeEach(async () => {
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
            expiresIn: 60400,
            maxExpiresIn: EXPIRES_IN,
            issuer: "spica",
            secretOrKey: "spica",
            audience: "spica",
            defaultIdentityIdentifier: "spica",
            defaultIdentityPassword: "spica",
            defaultIdentityPolicies: [
              "ApiKeyFullAccess",
              "BucketFullAccess",
              "IdentityFullAccess",
              "PassportFullAccess",
              "PolicyFullAccess",
              "UserFullAccess"
            ],
            blockingOptions: {
              failedAttemptLimit: 3,
              blockDurationMinutes: 10
            },
            refreshTokenExpiresIn: 60 * 60 * 24 * 3,
            refreshTokenHashSecret: "refresh_token_hash_secret",
            passwordHistoryLimit: 2,
            identityRealtime: false
          },
          userOptions: {
            expiresIn: EXPIRES_IN,
            maxExpiresIn: EXPIRES_IN,
            issuer: "spica",
            secretOrKey: "spica",
            audience: "spica",
            blockingOptions: {
              failedAttemptLimit: 3,
              blockDurationMinutes: 10
            },
            refreshTokenExpiresIn: 60 * 60 * 24 * 3,
            refreshTokenHashSecret: "refresh_token_hash_secret",
            passwordHistoryLimit: 2,
            userRealtime: false
          }
        })
      ]
    }).compile();

    app = module.createNestApplication();
    req = module.get(Request);
    await app.listen(req.socket);

    // Wait longer for default identity to be created
    await new Promise(resolve => setTimeout(resolve, 3000));

    const identityLoginRes = await req.post("/passport/identify", {
      identifier: "spica",
      password: "spica"
    });
    identityToken = identityLoginRes.body.token;

    const userListRes = await req.post(
      `/passport/user`,
      {
        username: "testuser",
        password: "password123"
      },
      {
        Authorization: `IDENTITY ${identityToken}`
      }
    );
    testUserId = idOf(userListRes.body).toString();
  });

  afterEach(() => app.close());

  describe("Login", () => {
    it("should allow normal login when user is not banned", async () => {
      const loginRes = await req.post("/passport/login", {
        username: "testuser",
        password: "password123"
      });

      expect(loginRes.statusCode).toEqual(200);
      expect(loginRes.body.token).toBeDefined();
    });

    it("should reject login when user is banned and show banned message", async () => {
      const now = setupFakeTimers();

      // Ban the user for 1 hour
      const bannedUntil = new Date(now);
      bannedUntil.setHours(bannedUntil.getHours() + 1);

      await req.put(
        `/passport/user/${testUserId}`,
        {
          username: "testuser",
          bannedUntil: bannedUntil.toISOString()
        },
        {Authorization: `IDENTITY ${identityToken}`}
      );

      const loginRes = await req.post("/passport/login", {
        username: "testuser",
        password: "password123"
      });

      expect(loginRes.statusCode).toEqual(401);
      expect(loginRes.body.message).toContain("User is banned. Try again after 1 hours.");

      jest.useRealTimers();
    });

    it("should allow login after ban expires using fake timers", async () => {
      const now = setupFakeTimers();

      // Ban the user for 1 hour
      const bannedUntil = new Date(now);
      bannedUntil.setHours(bannedUntil.getHours() + 1);

      await req.put(
        `/passport/user/${testUserId}`,
        {
          username: "testuser",
          bannedUntil: bannedUntil.toISOString()
        },
        {Authorization: `IDENTITY ${identityToken}`}
      );

      let loginRes = await req.post("/passport/login", {
        username: "testuser",
        password: "password123"
      });

      expect(loginRes.statusCode).toEqual(401);
      expect(loginRes.body.message).toContain("User is banned. Try again after 1 hours.");

      // Advance time by 1 hour 1 second
      jest.advanceTimersByTime(1 * 60 * 60 * 1000 + 1000);

      loginRes = await req.post("/passport/login", {
        username: "testuser",
        password: "password123"
      });

      expect(loginRes.statusCode).toEqual(200);
      expect(loginRes.body.token).toBeDefined();

      jest.useRealTimers();
    });
  });
});
