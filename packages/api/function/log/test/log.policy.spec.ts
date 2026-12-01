import {Global, INestApplication, Module} from "@nestjs/common";
import {Test} from "@nestjs/testing";
import {CoreTestingModule, Request} from "@spica-server/core-testing";
import {contractSuite} from "@spica-server/database-testing";
import {LogModule} from "@spica-server/function-log";
import {POLICY_RESOLVER, Statement} from "@spica-server/interface-passport-guard";
import {PassportTestingModule} from "@spica-server/passport-testing";

let policies: {name: string; statement: Statement[]}[] = [];

@Global()
@Module({
  providers: [{provide: POLICY_RESOLVER, useValue: async () => policies}],
  exports: [POLICY_RESOLVER]
})
class PolicyTestingModule {}

const grant = (...actions: string[]) => {
  policies = [
    {
      name: "policy",
      statement: actions.map(action => ({action, module: "function:logs"}) as Statement)
    }
  ];
};

contractSuite("Log Controller policies", engine => {
  let app: INestApplication;
  let req: Request;

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [
        engine.module(),
        CoreTestingModule,
        PolicyTestingModule,
        LogModule.forRoot({expireAfterSeconds: 60, realtime: false}),
        PassportTestingModule.initialize({skipActionCheck: false})
      ]
    }).compile();
    app = module.createNestApplication();
    req = module.get(Request);
    await app.listen(req.socket);
  });

  afterAll(() => app.close());

  it("should allow reading logs with function:logs:index", async () => {
    grant("function:logs:index");

    const res = await req.get("/function-logs");

    expect(res.statusCode).toBe(200);
  });

  it("should deny reading logs without function:logs:index", async () => {
    grant("function:logs:delete");

    const res = await req.get("/function-logs");

    expect(res.statusCode).toBe(403);
  });

  it("should deny reading logs when no policy is attached", async () => {
    policies = [];

    const res = await req.get("/function-logs");

    expect(res.statusCode).toBe(403);
  });
});
