import {ExecutionContext, ForbiddenException} from "@nestjs/common";
import {
  ActionGuard,
  SimpleActionGuard,
  createConditionEvaluator,
  getConditionError
} from "@spica-server/passport-guard";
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
      user: {_id: "user1", policies: ["Testing"]},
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
      await expect(authorize([statement(`principal.attributes.team == "a"`)])).rejects.toThrow(
        ForbiddenException
      );
    });

    it("should expose the strategy as principal.kind", async () => {
      const statements = [statement(`principal.kind == "apikey"`)];

      await expect(authorize(statements, {strategyType: "APIKEY"})).resolves.toBe(true);
      await expect(authorize(statements, {strategyType: "USER"})).rejects.toThrow(
        ForbiddenException
      );
    });

    it("should expose the principal id", async () => {
      await expect(authorize([statement(`principal.id == "user1"`)])).resolves.toBe(true);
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
        getConditionError(`request.ip == "10.0.0.5" && principal.kind in ["user", "identity"]`)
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
        'Unknown variable "document". Available variables: request, principal.'
      );
    });
  });
});
