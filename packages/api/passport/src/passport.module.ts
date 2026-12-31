import {DynamicModule, Global, Module} from "@nestjs/common";
import {PassportModule as CorePassportModule} from "@nestjs/passport";
import {ApiKeyModule} from "@spica-server/passport-apikey";
import {IdentityModule} from "@spica-server/passport-identity";
import {UserModule} from "@spica-server/passport-user";
import {PolicyModule} from "@spica-server/passport-policy";
import {GuardService} from "@spica-server/passport-guard-services";
import {RequestService} from "./options.js";
import {
  PassportOptions,
  PASSPORT_OPTIONS,
  REQUEST_SERVICE,
  STRATEGIES
} from "@spica-server/interface-passport";
import {PassportIdentityController} from "./passport.identity.controller.js";
import {PassportUserController} from "./passport.user.controller.js";
import {SamlService} from "./strategy/services/saml.service.js";
import {StrategyLoginService} from "./strategy/login.service.js";
import {StrategyController} from "./strategy/strategy.controller.js";
import {STRATEGY_LOGIN_REPOSITORY, STRATEGY_REPOSITORY} from "@spica-server/interface-passport";
import {provideRepository} from "@spica-server/data";
import {SchemaModule} from "@spica-server/core-schema";
import {initializeOAuthServices} from "./strategy/services/oauth/oauth.service.js";
import {AuthFactorModule} from "@spica-server/passport-authfactor";
import LoginSchema from "./schemas/login.json" with {type: "json"};
import PasswordlessLoginVerifySchema from "./schemas/passwordless-login-verify.json" with {type: "json"};
import StrategySchema from "./schemas/strategy.json" with {type: "json"};
import {RefreshTokenModule} from "@spica-server/passport-refresh_token";

@Global()
@Module({})
class PassportCoreModule {
  static initialize(options: PassportOptions): DynamicModule {
    return {
      module: PassportCoreModule,
      imports: [
        CorePassportModule.register({
          defaultStrategy: options.defaultStrategy,
          session: false
        })
      ],
      providers: [GuardService],
      exports: [CorePassportModule, GuardService]
    };
  }
}

@Module({})
export class PassportModule {
  constructor() {}

  static forRoot(options: PassportOptions): DynamicModule {
    return {
      module: PassportModule,
      controllers: [PassportIdentityController, PassportUserController, StrategyController],
      imports: [
        SchemaModule.forChild({
          schemas: [LoginSchema, StrategySchema, PasswordlessLoginVerifySchema]
        }),
        PassportCoreModule.initialize(options),
        IdentityModule.forRoot({...options.identityOptions, publicUrl: options.publicUrl}),
        UserModule.forRoot({...options.userOptions, publicUrl: options.publicUrl}),
        PolicyModule.forRoot({realtime: options.policyRealtime}),
        ApiKeyModule.forRoot({realtime: options.apikeyRealtime}),
        RefreshTokenModule.forRoot({
          expiresIn: options.identityOptions.refreshTokenExpiresIn,
          refreshTokenHashSecret: options.identityOptions.refreshTokenHashSecret,
          realtime: options.refreshTokenRealtime
        }),
        AuthFactorModule
      ],
      providers: [
        {
          provide: REQUEST_SERVICE,
          useClass: RequestService
        },
        provideRepository(STRATEGY_REPOSITORY),
        provideRepository(STRATEGY_LOGIN_REPOSITORY),
        StrategyLoginService,
        {
          provide: STRATEGIES,
          useFactory: (ser, ops, req) => {
            const oauthStrategies = initializeOAuthServices(ser, ops, req);
            const strategies = [...oauthStrategies, new SamlService(ser, ops)];

            return {
              find: (type: string, idp?: string) =>
                strategies.find(strategy => {
                  if (type == "oauth") {
                    return strategy.type == type && strategy.idp == idp;
                  }
                  return strategy.type == type;
                })
            };
          },
          inject: [STRATEGY_REPOSITORY, PASSPORT_OPTIONS, REQUEST_SERVICE]
        },
        {provide: PASSPORT_OPTIONS, useValue: options}
      ]
    };
  }
}
