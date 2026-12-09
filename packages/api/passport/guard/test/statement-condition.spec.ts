import {ExecutionContext, ForbiddenException} from "@nestjs/common";
import {
  ActionGuard,
  SimpleActionGuard,
  createConditionEvaluator,
  getConditionError
} from "@spica-server/passport-guard";
import {withId} from "@spica-server/data";
import {PolicyResolver} from "@spica-server/interface-passport-guard";

describe("statement conditions", () => {
  const statement = (condition?: string, overrides: object = {}) => ({
    action: "bucket:index",
    module: "bucket",
    ...(condition === undefined ? {} : {condition}),
    ...overrides
  });

  function createRequest(overrides: object = {}) {
    return {
      route: {path: "/bucket"},
      params: {},
      method: "GET",
      ip: "10.0.0.5",
      strategyType: "USER",
      user: withId({policies: ["Testing"]}, "user1"),
      ...overrides
    };
  }

  function createContext(request: object): ExecutionContext {
    return {
      switchToHttp: () => ({getRequest: () => request, getResponse: () => ({})}),
      getClass: () => class {},
      getHandler: () => ({name: "testing"})
    } as unknown as ExecutionContext;
  }

  const guards = [
    ["ActionGuard", ActionGuard],
    ["SimpleActionGuard", SimpleActionGuard]
  ] as const;

  describe.each(guards)("%s", (_, createGuard) => {
    function authorize(statements: object[], requestOverrides: object = {}) {
      const resolver: PolicyResolver = async () => [{name: "Testing", statement: statements}];
      const guard = new (createGuard("bucket:index"))(resolver);
      return guard.canActivate(createContext(createRequest(requestOverrides)));
    }

    it("should allow when the condition holds", async () => {
      await expect(authorize([statement(`request.ip == "10.0.0.5"`)])).resolves.toBe(true);
    });

    it("should treat a statement whose condition does not hold as absent", async () => {
      await expect(authorize([statement(`request.ip == "192.168.1.1"`)])).rejects.toThrow(
        ForbiddenException
      );
    });

    it("should fall through to another statement when the condition does not hold", async () => {
      await expect(
        authorize([statement(`request.ip == "192.168.1.1"`), statement()])
      ).resolves.toBe(true);
    });

    it("should keep statements without a condition working", async () => {
      await expect(authorize([statement()])).resolves.toBe(true);
    });

    it("should not allow when the condition cannot be parsed", async () => {
      await expect(authorize([statement(`request.ip ==`)])).rejects.toThrow(ForbiddenException);
    });

    it("should not allow when the condition calls a function incorrectly", async () => {
      await expect(authorize([statement(`has(request.ip, "a")`)])).rejects.toThrow(
        ForbiddenException
      );
    });

    it("should not allow when the condition does not evaluate to true", async () => {
      await expect(authorize([statement(`request.ip`)])).rejects.toThrow(ForbiddenException);
    });

    it("should not allow when the condition reads something that does not exist", async () => {
      await expect(authorize([statement(`auth.attributes.team == "a"`)])).rejects.toThrow(
        ForbiddenException
      );
    });

    it("should expose the strategy as auth.kind", async () => {
      const statements = [statement(`auth.kind == "apikey"`)];

      await expect(authorize(statements, {strategyType: "APIKEY"})).resolves.toBe(true);
      await expect(authorize(statements, {strategyType: "USER"})).rejects.toThrow(
        ForbiddenException
      );
    });

    it("should expose the record id as a string", async () => {
      await expect(authorize([statement(`auth.id == "user1"`)])).resolves.toBe(true);
    });

    it("should expose the request method", async () => {
      await expect(authorize([statement(`request.method == "GET"`)])).resolves.toBe(true);
      await expect(authorize([statement(`request.method == "POST"`)])).rejects.toThrow(
        ForbiddenException
      );
    });

    it("should expose the request time", async () => {
      await expect(authorize([statement(`unixTime(request.time) > 0`)])).resolves.toBe(true);
      await expect(authorize([statement(`unixTime(request.time) < 0`)])).rejects.toThrow(
        ForbiddenException
      );
    });

    it("should read the address of an IPv4 client reported as an IPv4-mapped IPv6 address", async () => {
      await expect(
        authorize([statement(`request.ip == "10.0.0.5"`)], {ip: "::ffff:10.0.0.5"})
      ).resolves.toBe(true);
    });

    it("should read the address from the socket of a WebSocket upgrade request", async () => {
      await expect(
        authorize([statement(`request.ip == "10.0.0.5"`)], {
          ip: undefined,
          socket: {remoteAddress: "10.0.0.5"}
        })
      ).resolves.toBe(true);
    });
  });

  describe("ActionGuard", () => {
    it("should not validate the resource of a statement whose condition does not hold", async () => {
      const resolver: PolicyResolver = async () => [
        {
          name: "Testing",
          statement: [
            statement(`request.ip == "192.168.1.1"`, {resource: {include: ["a/b"], exclude: []}})
          ]
        }
      ];
      const guard = new (ActionGuard("bucket:index"))(resolver);

      await expect(guard.canActivate(createContext(createRequest()))).rejects.toThrow(
        ForbiddenException
      );
    });

    it("should only collect resources of statements whose condition holds", async () => {
      class TestingController {}
      Reflect.defineMetadata("resourceFilter", {key: "t", index: 0}, TestingController, "testing");
      const resolver: PolicyResolver = async () => [
        {
          name: "Testing",
          statement: [
            statement(`request.ip == "10.0.0.5"`, {resource: {include: ["bucket1"], exclude: []}}),
            statement(`request.ip == "192.168.1.1"`, {
              resource: {include: ["bucket2"], exclude: []}
            })
          ]
        }
      ];
      const request: any = createRequest();
      const guard = new (ActionGuard("bucket:index"))(resolver);

      await guard.canActivate({
        ...createContext(request),
        getClass: () => TestingController
      } as unknown as ExecutionContext);

      expect(request.resourceFilter).toEqual({include: ["bucket1"], exclude: []});
    });
  });

  describe("auth", () => {
    const user = {
      ...withId({}, {toString: () => "abc123"} as any),
      username: "jane",
      email_verified_at: "2024-01-01",
      policies: ["Testing"],
      password: "hash",
      lastPasswords: ["old-hash"],
      authFactor: {type: "totp", config: {}, secret: "shh"},
      kind: "identity"
    };
    const holds = (condition: string, requestOverrides: object = {}) =>
      createConditionEvaluator(createRequest({user, ...requestOverrides}))({condition});

    it("should expose the fields of the record", () => {
      expect(holds(`auth.username == "jane"`)).toBe(true);
      expect(holds(`has(auth.email_verified_at)`)).toBe(true);
    });

    it("should expose the id as a string", () => {
      expect(holds(`auth.id == "abc123"`)).toBe(true);
    });

    it("should tell whether an auth factor is configured without exposing its secret", () => {
      expect(holds(`auth.authFactor.type == "totp"`)).toBe(true);
      expect(holds(`has(auth.authFactor.secret)`)).toBe(false);
      expect(holds(`has(auth.authFactor.config)`)).toBe(false);
    });

    it("should not expose secrets", () => {
      expect(holds(`has(auth.password)`)).toBe(false);
      expect(holds(`has(auth.lastPasswords)`)).toBe(false);
      expect(holds(`has(auth.key)`, {user: {...user, key: "api-key-value"}})).toBe(false);
    });

    it("should not let a field of the record change the kind", () => {
      expect(holds(`auth.kind == "user"`)).toBe(true);
    });

    it("should not change the request user", () => {
      holds(`auth.id == "abc123"`);
      expect(user.password).toBe("hash");
      expect(user.authFactor.secret).toBe("shh");
    });
  });

  describe("createConditionEvaluator", () => {
    it("should accept a statement without a condition", () => {
      expect(createConditionEvaluator(createRequest())({})).toBe(true);
    });

    it("should evaluate each statement against the same request", () => {
      const holds = createConditionEvaluator(createRequest());

      expect(holds({condition: `request.ip == "10.0.0.5"`})).toBe(true);
      expect(holds({condition: `request.ip == "10.0.0.6"`})).toBe(false);
    });
  });

  describe("getConditionError", () => {
    it("should accept a valid condition", () => {
      expect(
        getConditionError(`request.ip == "10.0.0.5" && auth.kind in ["user", "identity"]`)
      ).toBeUndefined();
    });

    it("should report a syntax error", () => {
      expect(getConditionError(`request.ip ==`)).toEqual(expect.any(String));
    });

    it("should report a function that is called incorrectly", () => {
      expect(getConditionError(`has(request.ip, "a")`)).toContain("accepts exactly 1 argument");
    });

    it("should report a variable that is not available", () => {
      expect(getConditionError(`document.title == "a"`)).toBe(
        'Unknown variable "document". Available variables: request, auth.'
      );
    });
  });
});
