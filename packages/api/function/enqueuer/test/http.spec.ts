import express from "express";
import {INestApplication} from "@nestjs/common";
import {NestExpressApplication} from "@nestjs/platform-express";
import {Test} from "@nestjs/testing";
import {CoreTestingModule, Request} from "@spica-server/core-testing";
import {HttpEnqueuer} from "@spica-server/function-enqueuer";
import {EventQueue, HttpQueue} from "@spica-server/function-queue";
import {event, Http} from "@spica-server/function-queue-proto";
import {HttpMethod} from "@spica-server/interface-function-enqueuer";
import {IGuardService} from "@spica-server/interface-passport-guard";

type TargetedHandler = express.RequestHandler & {target: event.Target};

function createNoopGuardService(): IGuardService {
  return {
    checkAuthentication: jest.fn().mockResolvedValue(true),
    checkAuthorization: jest.fn().mockResolvedValue(true)
  } as any;
}

/**
 * TODO: Provide some tests for req.query, req.headers and req.params
 * TODO: Check if req.method, req.url, req.path is set
 */

function createTarget(cwd?: string, handler?: string) {
  const target = new event.Target();
  target.cwd = cwd || "/tmp/fn1";
  target.handler = handler || "default";
  return target;
}

describe("http enqueuer", () => {
  let app: INestApplication;
  let req: Request;
  let httpEnqueuer: HttpEnqueuer;
  let noopTarget: event.Target;

  let eventQueue: {enqueue: jest.Mock; dequeue: jest.Mock};
  let httpQueue: {enqueue: jest.Mock; dequeue: jest.Mock};

  let corsOptions = {
    allowCredentials: true,
    allowedHeaders: ["*"],
    allowedMethods: ["*"],
    allowedOrigins: ["*"]
  };

  beforeEach(async () => {
    noopTarget = createTarget();
    const module = await Test.createTestingModule({
      imports: [CoreTestingModule]
    }).compile();

    app = module.createNestApplication();
    req = module.get(Request);

    eventQueue = {
      enqueue: jest.fn(),
      dequeue: jest.fn()
    };
    httpQueue = {
      enqueue: jest.fn(),
      dequeue: jest.fn()
    };

    await app.listen(req.socket);

    httpEnqueuer = new HttpEnqueuer(
      eventQueue as any,
      httpQueue as any,
      app.getHttpAdapter().getInstance(),
      corsOptions,
      createNoopGuardService()
    );
  });

  afterEach(() => {
    app.close();
  });

  describe("trigger paths on the Express 5 server", () => {
    let received: Http.Request;

    beforeEach(() => {
      httpQueue.enqueue.mockImplementation((_, request, response) => {
        received = request;
        response.end();
      });
    });

    const paramsOf = (request: Http.Request) =>
      Object.fromEntries(request.params.map(param => [param.key, param.value]));

    const subscribe = (path: string, method = HttpMethod.Get) =>
      httpEnqueuer.subscribe(noopTarget, {method, path, preflight: false});

    it("should keep supporting an unnamed wildcard", async () => {
      subscribe("/files/*");

      const response = await req.get("/fn-execute/files/a/b.txt");

      expect(response.statusCode).toEqual(200);
      expect(paramsOf(received)).toEqual({"0": "a/b.txt"});
    });

    it("should keep supporting an optional parameter", async () => {
      subscribe("/users/:id?");

      expect((await req.get("/fn-execute/users/7")).statusCode).toEqual(200);
      expect(paramsOf(received)).toEqual({id: "7"});

      expect((await req.get("/fn-execute/users")).statusCode).toEqual(200);
    });

    it("should keep parsing nested query parameters", async () => {
      subscribe("/search");

      await req.get("/fn-execute/search?filter[name]=spica&tag[]=a&tag[]=b");

      expect(JSON.parse(received.query)).toEqual({filter: {name: "spica"}, tag: ["a", "b"]});
    });

    it("should pass the raw body through", async () => {
      subscribe("/echo", HttpMethod.Post);

      await req.post("/fn-execute/echo", {name: "spica"});

      expect(JSON.parse(Buffer.from(received.body).toString())).toEqual({name: "spica"});
    });

    it("should answer 404 for a path without a trigger", async () => {
      const response = await req.get("/fn-execute/unknown");

      expect(response.statusCode).toEqual(404);
      expect(response.body.engine).toEqual("Function");
    });
  });

  it("should subscribe", () => {
    const options = {method: HttpMethod.Put, path: "/test", preflight: true};
    httpEnqueuer.subscribe(noopTarget, options);

    const routes = httpEnqueuer["router"].stack
      .filter(layer => layer.route && layer.route.path == "/test")
      .map(layer => layer.route);

    // one options and two put endpoints, one of put endpoints for allowing the preflight
    expect(routes.length).toEqual(3);

    const optionsRoute = routes[0].stack[0];
    const optionsCwdHandler = [
      (optionsRoute.handle as TargetedHandler).target.cwd,
      (optionsRoute.handle as TargetedHandler).target.handler
    ];

    expect(optionsRoute.method).toEqual("options");
    expect(optionsCwdHandler).toEqual(["/tmp/fn1", "default"]);

    const putRoutes = [routes[1].stack[0], routes[2].stack[0]];

    expect(putRoutes.map(r => r.method)).toEqual(["put", "put"]);

    const cwds = [
      (putRoutes[0].handle as TargetedHandler).target.cwd,
      (putRoutes[1].handle as TargetedHandler).target.cwd
    ];
    const handlers = [
      (putRoutes[0].handle as TargetedHandler).target.handler,
      (putRoutes[1].handle as TargetedHandler).target.handler
    ];

    expect(cwds).toEqual(["/tmp/fn1", "/tmp/fn1"]);
    expect(handlers).toEqual(["default", "default"]);
  });

  it("should unsubscribe", () => {
    const options1 = {method: HttpMethod.Post, path: "/test1", preflight: true};
    const options2 = {method: HttpMethod.Put, path: "/test2", preflight: true};
    const options3 = {method: HttpMethod.Delete, path: "/test3", preflight: true};

    const target1 = createTarget("/tmp/fn1", "handler1");
    const target2 = createTarget("/tmp/fn1", "handler2");
    const target3 = createTarget("/tmp/fn2", "handler1");

    httpEnqueuer.subscribe(target1, options1);
    httpEnqueuer.subscribe(target2, options2);
    httpEnqueuer.subscribe(target3, options3);

    httpEnqueuer.unsubscribe(target1);

    const routes = httpEnqueuer["router"].stack
      .filter(layer => layer.route && layer.route.path.startsWith("/test"))
      .map(layer => layer.route);

    expect(routes.length).toEqual(6);

    expect(routes.map(r => r.stack[0].method).includes("post")).toEqual(false);
    expect(routes.map(r => r.stack[0].method).includes("put")).toEqual(true);
    expect(routes.map(r => r.stack[0].method).includes("delete")).toEqual(true);
  });

  it("should not handle preflight requests on indistinct paths", async () => {
    const response = await req.options("/fn-execute/test12312");
    expect(response.statusCode).toBe(404);
  });

  it("should handle preflight requests", async () => {
    const options = {method: HttpMethod.Post, path: "/test", preflight: true};
    httpEnqueuer.subscribe(noopTarget, options);
    let response = await req.options("/fn-execute/test", {Origin: "test"});
    expect(response.statusCode).toBe(200);
    expect(response.body).toBeUndefined();
    expect(response.headers["access-control-allow-origin"]).toBe("test");
    httpEnqueuer.unsubscribe(noopTarget);
  });

  it("should not handle preflight requests but route", async () => {
    const spy = httpQueue.enqueue.mockImplementation((id, req, res) => {
      res.writeHead(200, undefined, {"Content-type": "application/json"});
      res.end(JSON.stringify({response: "back"}));
    });

    httpEnqueuer.subscribe(noopTarget, {
      method: HttpMethod.Post,
      path: "/test",
      preflight: false
    });

    const response = await req.options("/fn-execute/test");
    expect(response.statusCode).toBe(404);
    expect(spy).not.toHaveBeenCalled();
    const postResponse = await req.post("/fn-execute/test");
    expect(postResponse.body).toEqual({response: "back"});
    expect(spy).toHaveBeenCalledTimes(1);
    httpEnqueuer.unsubscribe(noopTarget);
  });

  it("should not handle preflight requests for head method", async () => {
    httpEnqueuer.subscribe(noopTarget, {
      method: HttpMethod.Head,
      path: "/test2",
      preflight: true
    });
    let response = await req.options("/fn-execute/test2");
    expect(response.statusCode).toBe(404);
    httpEnqueuer.unsubscribe(noopTarget);
  });

  it("should handle preflight requests on route", async () => {
    httpQueue.enqueue.mockImplementation((_, __, res) => {
      res.writeHead(200, undefined, {"Content-type": "application/json"});
      res.end(JSON.stringify({}));
    });
    httpEnqueuer.subscribe(noopTarget, {
      method: HttpMethod.Post,
      path: "/test1",
      preflight: true
    });
    const response = await req.post("/fn-execute/test1", {}, {Origin: "test"});
    expect(response.headers["access-control-allow-origin"]).toBe("test");
    expect(response.body).toEqual({});
    httpEnqueuer.unsubscribe(noopTarget);
  });

  it("should handle preflight and route conflicts gracefully", async () => {
    const spy = httpQueue.enqueue.mockImplementation((id, req, res) => {
      res.writeHead(200, undefined, {"Content-type": "application/json"});
      res.end(JSON.stringify({method: req.method}));
    });

    // PUT
    const putTarget = new event.Target();
    putTarget.cwd = "/tmp/fn1";
    putTarget.handler = "put";

    httpEnqueuer.subscribe(putTarget, {
      method: HttpMethod.Put,
      path: "/sameroute",
      preflight: true
    });

    let response = await req.options("/fn-execute/sameroute");
    expect(response.statusCode).toBe(200);
    expect(spy).not.toHaveBeenCalled();

    response = await req.put("/fn-execute/sameroute");
    expect(response.statusCode).toBe(200);
    expect(response.body).toEqual({method: "PUT"});
    expect(spy).toHaveBeenCalledTimes(1);

    // Reset calls
    spy.mockClear();

    // POST
    const postTarget = new event.Target();
    postTarget.cwd = "/tmp/fn1";
    postTarget.handler = "post";
    httpEnqueuer.subscribe(postTarget, {
      method: HttpMethod.Post,
      path: "/sameroute",
      preflight: true
    });

    response = await req.options("/fn-execute/sameroute");
    expect(response.statusCode).toBe(200);
    expect(spy).not.toHaveBeenCalled();

    response = await req.post("/fn-execute/sameroute");
    expect(response.statusCode).toBe(200);
    expect(response.body).toEqual({method: "POST"});
    expect(spy).toHaveBeenCalledTimes(1);

    // Reset calls
    spy.mockClear();

    // Remove post target and test if we still have the preflight route
    httpEnqueuer.unsubscribe(postTarget);

    response = await req.options("/fn-execute/sameroute", {Origin: "test"});
    expect(response.body).toBeUndefined();
    expect(response.headers["access-control-allow-origin"]).toBe("test");
    response = await req.options("/fn-execute/sameroute");
    expect(response.statusCode).toBe(200);
  });

  it("should handle preflight conflicts with get, head and post method on same path", async () => {
    // HEAD
    const headTarget = new event.Target();
    headTarget.cwd = "/tmp/fn2";
    headTarget.handler = "fn1";
    httpEnqueuer.subscribe(headTarget, {
      method: HttpMethod.Head,
      path: "conflictedpath",
      preflight: true
    });

    // GET
    const getTarget = new event.Target();
    getTarget.cwd = "/tmp/fn2";
    getTarget.handler = "default";
    httpEnqueuer.subscribe(getTarget, {
      method: HttpMethod.Get,
      path: "/conflictedpath",
      preflight: true
    });

    // POST
    const postTarget = new event.Target();
    postTarget.cwd = "/tmp/fn2";
    postTarget.handler = "default";
    httpEnqueuer.subscribe(postTarget, {
      method: HttpMethod.Post,
      path: "/conflictedpath/",
      preflight: true
    });

    let response = await req.options("/fn-execute/conflictedpath", {Origin: "test"});
    expect(response.statusCode).toBe(200);
    expect(response.headers["access-control-allow-origin"]).toBe("test");

    // Remove Head method and see if we still have the preflight.
    httpEnqueuer.unsubscribe(headTarget);

    response = await req.options("/fn-execute/conflictedpath", {Origin: "test"});
    expect(response.statusCode).toBe(200);
    expect(response.headers["access-control-allow-origin"]).toBe("test");

    // Remove Get method and see if we still have the preflight.
    httpEnqueuer.unsubscribe(headTarget);

    response = await req.options("/fn-execute/conflictedpath", {Origin: "test"});
    expect(response.statusCode).toBe(200);
    expect(response.headers["access-control-allow-origin"]).toBe("test");
  });

  it("should forward body", async () => {
    // End the request immediately.
    httpQueue.enqueue.mockImplementation((id, req, res) => res.end());

    httpEnqueuer.subscribe(noopTarget, {
      method: HttpMethod.Post,
      path: "/test",
      preflight: false
    });
    await req.post("/fn-execute/test", {test: 1}, {"Content-type": "application/json"});
    expect(httpQueue.enqueue).toHaveBeenCalledTimes(1);
    expect(
      Array.from(httpQueue.enqueue.mock.calls[httpQueue.enqueue.mock.calls.length - 1][1].body)
    ).toEqual([123, 34, 116, 101, 115, 116, 34, 58, 49, 125]);
  });

  it("should reject requests exceeding the default 10mb body size limit", async () => {
    httpEnqueuer.subscribe(noopTarget, {
      method: HttpMethod.Post,
      path: "/test",
      preflight: false
    });
    const bodyExceeding10mb = Buffer.alloc(11 * 1024 * 1024, "a");
    const response = await req
      .post("/fn-execute/test", bodyExceeding10mb, {"Content-type": "application/octet-stream"})
      .catch(e => e.response);
    expect(response.statusCode).toBe(413);
  });

  it("should respect a custom payloadSizeLimit passed to the constructor", async () => {
    const module = await Test.createTestingModule({
      imports: [CoreTestingModule]
    }).compile();
    const customApp = module.createNestApplication();
    const customReq = module.get(Request);
    await customApp.listen(customReq.socket);

    const customEnqueuer = new HttpEnqueuer(
      eventQueue as any,
      httpQueue as any,
      customApp.getHttpAdapter().getInstance(),
      corsOptions,
      createNoopGuardService(),
      undefined,
      1 // 1 MiB custom limit
    );

    customEnqueuer.subscribe(noopTarget, {
      method: HttpMethod.Post,
      path: "/large",
      preflight: false
    });

    // Body exceeding 1 MiB should be rejected with 413
    const bigBody = Buffer.alloc(2 * 1024 * 1024, "a");
    const rejected = await customReq
      .post("/fn-execute/large", bigBody, {"Content-type": "application/octet-stream"})
      .catch(e => e.response);
    expect(rejected.statusCode).toBe(413);

    // Body within 1 MiB should be accepted
    httpQueue.enqueue.mockImplementation((id, _req, res) => res.end());
    const smallBody = Buffer.alloc(512 * 1024, "a");
    await customReq.post("/fn-execute/large", smallBody, {
      "Content-type": "application/octet-stream"
    });
    expect(httpQueue.enqueue).toHaveBeenCalled();

    await customApp.close();
  });

  it("should dequeue when connection is closed", done => {
    httpQueue.enqueue.mockImplementation((id, req, res) => {
      res.connection.destroy();
    });
    httpEnqueuer.subscribe(noopTarget, {
      method: HttpMethod.Get,
      path: "/test",
      preflight: false
    });
    expect(httpQueue.dequeue).not.toHaveBeenCalled();
    req.get("/fn-execute/test", {}).catch(() => {
      expect(httpQueue.dequeue).toHaveBeenCalled();
      httpEnqueuer.unsubscribe(noopTarget);
      done();
    });
  });

  describe("onEventsAreLost", () => {
    function fakeResponse(headersSent: boolean) {
      const response: any = {headersSent, end: jest.fn()};
      response.status = jest.fn().mockReturnValue(response);
      response.json = jest.fn().mockReturnValue(response);
      return response;
    }

    it("should answer with 504 and release the request", () => {
      const response = fakeResponse(false);
      httpQueue["get"] = jest.fn().mockReturnValue({response});

      httpEnqueuer.onEventsAreLost(["ev1"]);

      expect(response.status).toHaveBeenCalledWith(504);
      expect(response.json).toHaveBeenCalledWith(expect.objectContaining({statusCode: 504}));
      expect(httpQueue.dequeue).toHaveBeenCalledWith("ev1");
    });

    it("should end a response that already started instead of sending a status", () => {
      const response = fakeResponse(true);
      httpQueue["get"] = jest.fn().mockReturnValue({response});

      httpEnqueuer.onEventsAreLost(["ev1"]);

      expect(response.status).not.toHaveBeenCalled();
      expect(response.end).toHaveBeenCalledTimes(1);
      expect(httpQueue.dequeue).toHaveBeenCalledWith("ev1");
    });

    it("should ignore events that have no pending http response", () => {
      httpQueue["get"] = jest.fn().mockReturnValue({response: undefined});

      httpEnqueuer.onEventsAreLost(["ev1"]);

      expect(httpQueue.dequeue).not.toHaveBeenCalled();
    });
  });
});

describe("http enqueuer with authentication and authorization", () => {
  let app: INestApplication;
  let req: Request;
  let httpEnqueuer: HttpEnqueuer;
  let noopTarget: event.Target;

  let eventQueue: {enqueue: jest.Mock; dequeue: jest.Mock};
  let httpQueue: {enqueue: jest.Mock; dequeue: jest.Mock};

  let guardService: {
    checkAuthentication: jest.Mock;
    checkAuthorization: jest.Mock;
  };

  let corsOptions = {
    allowCredentials: true,
    allowedHeaders: ["*"],
    allowedMethods: ["*"],
    allowedOrigins: ["*"]
  };

  function createTarget(cwd?: string, handler?: string) {
    const target = new event.Target();
    target.cwd = cwd || "/tmp/fn1";
    target.handler = handler || "default";
    target.id = "function_id_1";
    return target;
  }

  beforeEach(async () => {
    noopTarget = createTarget();
    const module = await Test.createTestingModule({
      imports: [CoreTestingModule]
    }).compile();

    app = module.createNestApplication();
    req = module.get(Request);

    eventQueue = {
      enqueue: jest.fn(),
      dequeue: jest.fn()
    };
    httpQueue = {
      enqueue: jest.fn(),
      dequeue: jest.fn()
    };

    guardService = {
      checkAuthentication: jest.fn().mockResolvedValue(true),
      checkAuthorization: jest.fn().mockResolvedValue(true)
    };

    await app.listen(req.socket);

    httpEnqueuer = new HttpEnqueuer(
      eventQueue as any,
      httpQueue as any,
      app.getHttpAdapter().getInstance(),
      corsOptions,
      guardService as any
    );
  });

  afterEach(() => {
    app.close();
  });

  it("should perform authentication when authenticate strategies are provided", async () => {
    httpQueue.enqueue.mockImplementation((id, req, res) => res.end());

    httpEnqueuer.subscribe(noopTarget, {
      method: HttpMethod.Get,
      path: "/auth-test",
      preflight: false,
      authenticate: ["IDENTITY"],
      authorize: false
    });

    await req.get("/fn-execute/auth-test");

    expect(guardService.checkAuthentication).toHaveBeenCalledTimes(1);
    expect(guardService.checkAuthentication).toHaveBeenCalledWith(
      expect.objectContaining({
        allowedStrategies: ["IDENTITY"]
      })
    );
    expect(eventQueue.enqueue).toHaveBeenCalledTimes(1);

    httpEnqueuer.unsubscribe(noopTarget);
  });

  it("should return 401 when authentication fails", async () => {
    const error = new Error("Unauthorized");
    (error as any).status = 401;
    guardService.checkAuthentication.mockRejectedValue(error);

    httpEnqueuer.subscribe(noopTarget, {
      method: HttpMethod.Get,
      path: "/auth-fail",
      preflight: false,
      authenticate: ["IDENTITY"],
      authorize: false
    });

    const response = await req.get("/fn-execute/auth-fail");

    expect(response.statusCode).toBe(401);
    expect(response.body).toEqual({message: "Unauthorized"});
    expect(eventQueue.enqueue).not.toHaveBeenCalled();
    expect(httpQueue.enqueue).not.toHaveBeenCalled();

    httpEnqueuer.unsubscribe(noopTarget);
  });

  it("should perform authorization when both authenticate and authorize are set", async () => {
    httpQueue.enqueue.mockImplementation((id, req, res) => res.end());

    httpEnqueuer.subscribe(noopTarget, {
      method: HttpMethod.Post,
      path: "/authz-test",
      preflight: false,
      authenticate: ["APIKEY"],
      authorize: true
    });

    await req.post("/fn-execute/authz-test");

    expect(guardService.checkAuthentication).toHaveBeenCalledTimes(1);
    expect(guardService.checkAuthentication).toHaveBeenCalledWith(
      expect.objectContaining({
        allowedStrategies: ["APIKEY"]
      })
    );

    expect(guardService.checkAuthorization).toHaveBeenCalledTimes(1);
    expect(guardService.checkAuthorization).toHaveBeenCalledWith(
      expect.objectContaining({
        actions: ["function:invoke"]
      })
    );

    expect(eventQueue.enqueue).toHaveBeenCalledTimes(1);

    httpEnqueuer.unsubscribe(noopTarget);
  });

  it("should set correct route path and params for authorization check", async () => {
    httpQueue.enqueue.mockImplementation((id, req, res) => res.end());

    let capturedRoute: any;
    let capturedParams: any;
    guardService.checkAuthorization.mockImplementation(({request}) => {
      capturedRoute = {...request.route};
      capturedParams = {...request.params};
      return Promise.resolve(true);
    });

    const target = createTarget("/tmp/fn1", "myHandler");
    target.id = "abc123";

    httpEnqueuer.subscribe(target, {
      method: HttpMethod.Get,
      path: "/authz-params",
      preflight: false,
      authenticate: ["IDENTITY"],
      authorize: true
    });

    await req.get("/fn-execute/authz-params");

    expect(capturedRoute).toEqual({path: "function/:functionId/invoke/:handlerId"});
    expect(capturedParams).toEqual({functionId: "abc123", handlerId: "myHandler"});

    httpEnqueuer.unsubscribe(target);
  });

  it("should return 403 when authorization fails", async () => {
    const error = new Error("Forbidden");
    (error as any).status = 403;
    guardService.checkAuthorization.mockRejectedValue(error);

    httpEnqueuer.subscribe(noopTarget, {
      method: HttpMethod.Get,
      path: "/authz-fail",
      preflight: false,
      authenticate: ["APIKEY"],
      authorize: true
    });

    const response = await req.get("/fn-execute/authz-fail");

    expect(response.statusCode).toBe(403);
    expect(response.body).toEqual({message: "Forbidden"});
    expect(guardService.checkAuthentication).toHaveBeenCalledTimes(1);
    expect(eventQueue.enqueue).not.toHaveBeenCalled();
    expect(httpQueue.enqueue).not.toHaveBeenCalled();

    httpEnqueuer.unsubscribe(noopTarget);
  });

  it("should skip auth when authenticate is empty array", async () => {
    httpQueue.enqueue.mockImplementation((id, req, res) => res.end());

    httpEnqueuer.subscribe(noopTarget, {
      method: HttpMethod.Get,
      path: "/no-auth",
      preflight: false,
      authenticate: [],
      authorize: false
    });

    await req.get("/fn-execute/no-auth");

    expect(guardService.checkAuthentication).not.toHaveBeenCalled();
    expect(guardService.checkAuthorization).not.toHaveBeenCalled();
    expect(eventQueue.enqueue).toHaveBeenCalledTimes(1);

    httpEnqueuer.unsubscribe(noopTarget);
  });

  it("should skip auth when authenticate is undefined", async () => {
    httpQueue.enqueue.mockImplementation((id, req, res) => res.end());

    httpEnqueuer.subscribe(noopTarget, {
      method: HttpMethod.Get,
      path: "/no-auth-undef",
      preflight: false
    });

    await req.get("/fn-execute/no-auth-undef");

    expect(guardService.checkAuthentication).not.toHaveBeenCalled();
    expect(guardService.checkAuthorization).not.toHaveBeenCalled();
    expect(eventQueue.enqueue).toHaveBeenCalledTimes(1);

    httpEnqueuer.unsubscribe(noopTarget);
  });

  it("should ignore authorize when authenticate is empty", async () => {
    httpQueue.enqueue.mockImplementation((id, req, res) => res.end());

    httpEnqueuer.subscribe(noopTarget, {
      method: HttpMethod.Get,
      path: "/authz-no-authn",
      preflight: false,
      authenticate: [],
      authorize: true
    });

    await req.get("/fn-execute/authz-no-authn");

    expect(guardService.checkAuthentication).not.toHaveBeenCalled();
    expect(guardService.checkAuthorization).not.toHaveBeenCalled();
    expect(eventQueue.enqueue).toHaveBeenCalledTimes(1);

    httpEnqueuer.unsubscribe(noopTarget);
  });

  it("should accept multiple authentication strategies", async () => {
    httpQueue.enqueue.mockImplementation((id, req, res) => res.end());

    httpEnqueuer.subscribe(noopTarget, {
      method: HttpMethod.Get,
      path: "/multi-auth",
      preflight: false,
      authenticate: ["IDENTITY", "APIKEY", "USER"],
      authorize: false
    });

    await req.get("/fn-execute/multi-auth");

    expect(guardService.checkAuthentication).toHaveBeenCalledWith(
      expect.objectContaining({
        allowedStrategies: ["IDENTITY", "APIKEY", "USER"]
      })
    );
    expect(eventQueue.enqueue).toHaveBeenCalledTimes(1);

    httpEnqueuer.unsubscribe(noopTarget);
  });

  it("should enqueue event after successful authentication and authorization", async () => {
    httpQueue.enqueue.mockImplementation((id, req, res) => {
      res.writeHead(200, undefined, {"Content-type": "application/json"});
      res.end(JSON.stringify({success: true}));
    });

    httpEnqueuer.subscribe(noopTarget, {
      method: HttpMethod.Post,
      path: "/full-auth",
      preflight: false,
      authenticate: ["IDENTITY"],
      authorize: true
    });

    const response = await req.post("/fn-execute/full-auth");

    expect(response.statusCode).toBe(200);
    expect(response.body).toEqual({success: true});
    expect(guardService.checkAuthentication).toHaveBeenCalledTimes(1);
    expect(guardService.checkAuthorization).toHaveBeenCalledTimes(1);
    expect(eventQueue.enqueue).toHaveBeenCalledTimes(1);
    expect(httpQueue.enqueue).toHaveBeenCalledTimes(1);

    httpEnqueuer.unsubscribe(noopTarget);
  });

  it("should not call checkAuthorization when authorize is false even with authenticate set", async () => {
    httpQueue.enqueue.mockImplementation((id, req, res) => res.end());

    httpEnqueuer.subscribe(noopTarget, {
      method: HttpMethod.Get,
      path: "/auth-no-authz",
      preflight: false,
      authenticate: ["IDENTITY"],
      authorize: false
    });

    await req.get("/fn-execute/auth-no-authz");

    expect(guardService.checkAuthentication).toHaveBeenCalledTimes(1);
    expect(guardService.checkAuthorization).not.toHaveBeenCalled();
    expect(eventQueue.enqueue).toHaveBeenCalledTimes(1);

    httpEnqueuer.unsubscribe(noopTarget);
  });
});

describe("http enqueuer with rate limiting", () => {
  let app: INestApplication;
  let req: Request;
  let httpEnqueuer: HttpEnqueuer;
  let noopTarget: event.Target;

  let eventQueue: {enqueue: jest.Mock; dequeue: jest.Mock};
  let httpQueue: {enqueue: jest.Mock; dequeue: jest.Mock};

  let guardService: {
    checkAuthentication: jest.Mock;
    checkAuthorization: jest.Mock;
  };

  let corsOptions = {
    allowCredentials: true,
    allowedHeaders: ["*"],
    allowedMethods: ["*"],
    allowedOrigins: ["*"]
  };

  function createTarget(cwd?: string, handler?: string) {
    const target = new event.Target();
    target.cwd = cwd || "/tmp/fn1";
    target.handler = handler || "default";
    target.id = "function_id_1";
    return target;
  }

  beforeEach(async () => {
    noopTarget = createTarget();
    const module = await Test.createTestingModule({
      imports: [CoreTestingModule]
    }).compile();

    app = module.createNestApplication<NestExpressApplication>();
    app.getHttpAdapter().getInstance().set("trust proxy", true);
    req = module.get(Request);

    eventQueue = {
      enqueue: jest.fn(),
      dequeue: jest.fn()
    };
    httpQueue = {
      enqueue: jest.fn(),
      dequeue: jest.fn()
    };

    guardService = {
      checkAuthentication: jest.fn().mockResolvedValue(true),
      checkAuthorization: jest.fn().mockResolvedValue(true)
    };

    await app.listen(req.socket);

    httpEnqueuer = new HttpEnqueuer(
      eventQueue as any,
      httpQueue as any,
      app.getHttpAdapter().getInstance(),
      corsOptions,
      guardService as any
    );
  });

  afterEach(() => {
    app.close();
  });

  it("should enqueue event when no rateLimit is configured", async () => {
    httpQueue.enqueue.mockImplementation((id, req, res) => res.end());

    httpEnqueuer.subscribe(noopTarget, {
      method: HttpMethod.Get,
      path: "/no-limit",
      preflight: false
    });

    const response = await req.get("/fn-execute/no-limit", undefined, {
      "X-Forwarded-For": "1.2.3.4"
    });

    expect(response.statusCode).toBe(200);
    expect(eventQueue.enqueue).toHaveBeenCalledTimes(1);
    expect(response.headers["x-ratelimit-limit"]).toBeUndefined();

    httpEnqueuer.unsubscribe(noopTarget);
  });

  it("should enqueue event when within rate limit", async () => {
    httpQueue.enqueue.mockImplementation((id, req, res) => res.end());

    httpEnqueuer.subscribe(noopTarget, {
      method: HttpMethod.Get,
      path: "/rate-ok",
      preflight: false,
      rateLimit: {limit: 3, ttl: 60_000}
    });

    const response = await req.get("/fn-execute/rate-ok", undefined, {
      "X-Forwarded-For": "1.2.3.4"
    });

    expect(response.statusCode).toBe(200);
    expect(eventQueue.enqueue).toHaveBeenCalledTimes(1);
    expect(response.headers["x-ratelimit-limit"]).toBe("3");
    expect(response.headers["x-ratelimit-remaining"]).toBe("2");
    expect(response.headers["x-ratelimit-reset"]).toBeDefined();

    httpEnqueuer.unsubscribe(noopTarget);
  });

  it("should enqueue event when rate limiting is removed", async () => {
    httpQueue.enqueue.mockImplementation((id, req, res) => res.end());

    httpEnqueuer.subscribe(noopTarget, {
      method: HttpMethod.Get,
      path: "/rate-toggle",
      preflight: false,
      rateLimit: {limit: 1, ttl: 60_000}
    });

    const ip = {"X-Forwarded-For": "1.2.3.4"};

    // First request passes (within limit)
    const response1 = await req.get("/fn-execute/rate-toggle", undefined, ip);
    expect(response1.statusCode).toBe(200);
    expect(eventQueue.enqueue).toHaveBeenCalledTimes(1);

    // Second request is blocked (exceeds limit)
    const response2 = await req.get("/fn-execute/rate-toggle", undefined, ip);
    expect(response2.statusCode).toBe(429);
    expect(eventQueue.enqueue).toHaveBeenCalledTimes(1);

    // Re-subscribe without rate limit
    httpEnqueuer.unsubscribe(noopTarget);
    httpEnqueuer.subscribe(noopTarget, {
      method: HttpMethod.Get,
      path: "/rate-toggle",
      preflight: false
    });

    // Third request passes with no rate limit headers
    const response3 = await req.get("/fn-execute/rate-toggle", undefined, ip);
    expect(response3.statusCode).toBe(200);
    expect(eventQueue.enqueue).toHaveBeenCalledTimes(2);
    expect(response3.headers["x-ratelimit-limit"]).toBeUndefined();

    httpEnqueuer.unsubscribe(noopTarget);
  });

  it("should return 429 when rate limit is exceeded", async () => {
    httpQueue.enqueue.mockImplementation((id, req, res) => res.end());

    httpEnqueuer.subscribe(noopTarget, {
      method: HttpMethod.Get,
      path: "/rate-exceed",
      preflight: false,
      rateLimit: {limit: 2, ttl: 60_000}
    });

    const ip = {"X-Forwarded-For": "1.2.3.4"};
    await req.get("/fn-execute/rate-exceed", undefined, ip);
    await req.get("/fn-execute/rate-exceed", undefined, ip);

    eventQueue.enqueue.mockClear();
    httpQueue.enqueue.mockClear();

    const response = await req.get("/fn-execute/rate-exceed", undefined, ip);

    expect(response.statusCode).toBe(429);
    expect(response.body).toEqual({
      statusCode: 429,
      message: "Too many requests. Please try again later.",
      error: "Too Many Requests"
    });
    expect(response.headers["x-ratelimit-limit"]).toBe("2");
    expect(response.headers["x-ratelimit-remaining"]).toBe("0");
    expect(response.headers["retry-after"]).toBeDefined();
    expect(eventQueue.enqueue).not.toHaveBeenCalled();
    expect(httpQueue.enqueue).not.toHaveBeenCalled();

    httpEnqueuer.unsubscribe(noopTarget);
  });

  it("should use new config when trigger is re-added with different rate limit", async () => {
    httpQueue.enqueue.mockImplementation((id, req, res) => res.end());

    httpEnqueuer.subscribe(noopTarget, {
      method: HttpMethod.Get,
      path: "/rate-reconfig",
      preflight: false,
      rateLimit: {limit: 1, ttl: 60_000}
    });

    const ip = {"X-Forwarded-For": "1.2.3.4"};
    await req.get("/fn-execute/rate-reconfig", undefined, ip);
    const blocked = await req.get("/fn-execute/rate-reconfig", undefined, ip);
    expect(blocked.statusCode).toBe(429);

    httpEnqueuer.unsubscribe(noopTarget);

    httpEnqueuer.subscribe(noopTarget, {
      method: HttpMethod.Get,
      path: "/rate-reconfig",
      preflight: false,
      rateLimit: {limit: 5, ttl: 60_000}
    });

    const response = await req.get("/fn-execute/rate-reconfig", undefined, ip);
    expect(response.statusCode).toBe(200);
    expect(response.headers["x-ratelimit-limit"]).toBe("5");
    expect(response.headers["x-ratelimit-remaining"]).toBe("4");

    httpEnqueuer.unsubscribe(noopTarget);
  });
});

describe("http enqueuer client ip", () => {
  let apps: INestApplication[] = [];

  const corsOptions = {
    allowCredentials: true,
    allowedHeaders: ["*"],
    allowedMethods: ["*"],
    allowedOrigins: ["*"]
  };

  async function createFixture(trustProxy: any) {
    const module = await Test.createTestingModule({
      imports: [CoreTestingModule]
    }).compile();

    const app = module.createNestApplication<NestExpressApplication>();
    const instance = app.getHttpAdapter().getInstance();
    instance.set("trust proxy", trustProxy);

    // Mirrors how the api itself derives the client ip, so both sides can be compared.
    instance.get("/api-ip", (req, res) => res.json({ip: req.ip}));

    const request = module.get(Request);
    await app.listen(request.socket);
    apps.push(app);

    const httpQueue = {enqueue: jest.fn(), dequeue: jest.fn()};
    httpQueue.enqueue.mockImplementation((id, req, res) => res.end());

    const enqueuer = new HttpEnqueuer(
      {enqueue: jest.fn(), dequeue: jest.fn()} as any,
      httpQueue as any,
      instance,
      corsOptions,
      createNoopGuardService()
    );

    enqueuer.subscribe(createTarget(), {
      method: HttpMethod.Get,
      path: "/ip",
      preflight: false
    });

    return {request, httpQueue};
  }

  afterEach(async () => {
    await Promise.all(apps.map(app => app.close()));
    apps = [];
  });

  it("should hand the function the ip the api resolved", async () => {
    const fixture = await createFixture(true);
    // A chain, so the resolved ip is only the leftmost hop and the raw header differs from it.
    const forwardedFor = "1.2.3.4, 5.6.7.8";
    const headers = {"X-Forwarded-For": forwardedFor};

    await fixture.request.get("/fn-execute/ip", undefined, headers);
    const apiIp = await fixture.request
      .get<{ip: string}>("/api-ip", undefined, headers)
      .then(response => response.body.ip);

    const request = fixture.httpQueue.enqueue.mock.calls[0][1];
    const forwardedHeader = request.headers.find(h => h.key == "x-forwarded-for");

    expect(request.ip).toBeDefined();
    expect(request.ip).toBe(apiIp);
    // The header keeps travelling on its own channel, untouched by the ip we now carry.
    expect(forwardedHeader.value).toBe(forwardedFor);
    expect(forwardedHeader.value).not.toBe(request.ip);
  });

  it("should leave the ip unset when the api cannot resolve one", async () => {
    const fixture = await createFixture(false);

    await fixture.request.get("/fn-execute/ip");

    const request = fixture.httpQueue.enqueue.mock.calls[0][1];

    expect(request.ip).toBeUndefined();
    // An unset field must not reach the wire at all.
    expect(Http.Request.deserialize(request.serialize()).ip).toBeUndefined();
  });
});
