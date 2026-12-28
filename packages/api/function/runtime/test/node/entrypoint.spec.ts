import {
  DatabaseQueue,
  EventQueue,
  FirehoseQueue,
  HttpQueue,
  RabbitMQQueue
} from "@spica-server/function-queue";
import {Database, event, Firehose, Http, RabbitMQ} from "@spica-server/function-queue-proto";
import {Builder} from "@spica-server/function-builder";
import {BuildMeta} from "@spica-server/interface-function-builder";
import {LegacyBuilder} from "@spica-server/function-builder-legacy";
import {RollupBuilder} from "@spica-server/function-builder-rollup";
import {Node} from "@spica-server/function-scheduler";
import {FunctionTestBed} from "@spica-server/function/runtime/testing";
import fs from "fs";
import http from "http";
import {AddressInfo} from "net";
import os from "os";
import path from "path";
import {PassThrough, Writable} from "stream";
import WebSocket from "ws";
import {getFreeAddress} from "@spica-server/core-testing";

process.env.DISABLE_LOGGER = "true";

describe("Entrypoint", () => {
  let queue: EventQueue;

  let runtime: Node;
  let builder: Builder;
  let enqueueSpy: jest.Mock;
  let popSpy: jest.Mock;
  let meta: BuildMeta = {
    cwd: undefined,
    entrypoints: {build: undefined, runtime: undefined},
    outDir: ".build"
  };
  let id = 0;

  let queueSize = 0;

  let writeSpy: jest.SpyInstance;

  let stream: PassThrough;

  function initializeFn(index: string) {
    meta.entrypoints = builder.description.entrypoints;
    meta.cwd = FunctionTestBed.initialize(index, meta);
    return builder.build(meta);
  }

  function spawn(stdout?: Writable, idOverride?: string): any {
    const worker = runtime.spawn({
      id: idOverride != undefined ? idOverride : String(++id),
      env: {
        __INTERNAL__SPICA__MONGOURL__: process.env.DATABASE_URI,
        __INTERNAL__SPICA__MONGODBNAME__: process.env.DATABASE_NAME,
        __INTERNAL__SPICA__MONGOREPL__: process.env.REPLICA_SET
      },
      entrypointPath: process.env.FUNCTION_SPAWN_ENTRYPOINT_PATH
    });

    const stream = stdout || new PassThrough();

    worker.attach(stream, stream);

    return new Promise((resolve, reject) => {
      worker.once("error", e => {
        reject(e);
      });

      worker.once("exit", code => {
        if (code == 0) {
          resolve(code);
        } else {
          reject(code);
        }
      });
    });
  }

  function spawnWarm(stdout: Writable, warmEnv: {[key: string]: string}) {
    const worker = runtime.spawn({
      id: String(++id),
      env: {
        __INTERNAL__SPICA__MONGOURL__: process.env.DATABASE_URI,
        __INTERNAL__SPICA__MONGODBNAME__: process.env.DATABASE_NAME,
        __INTERNAL__SPICA__MONGOREPL__: process.env.REPLICA_SET,
        WARM: "true",
        WARM_CWD: meta.cwd,
        WARM_ENV: JSON.stringify(warmEnv)
      },
      entrypointPath: process.env.FUNCTION_SPAWN_ENTRYPOINT_PATH
    });

    worker.attach(stdout, stdout);

    return worker;
  }

  beforeEach(async () => {
    process.env.FUNCTION_GRPC_ADDRESS = await getFreeAddress();
  });

  beforeEach(async () => {
    // Push model: the worker opens one subscribe stream, so the first callback hands us a
    // persistent `push` fn (kept across events, unlike the old one-shot pop `schedule`).
    let push;
    let event;

    function process() {
      if (push && event) {
        queueSize--;
        push(event);
        event = undefined;
      }
    }

    popSpy = jest.fn((_, p) => {
      push = p;
      process();
    });

    enqueueSpy = jest.fn(e => {
      queueSize++;
      event = e;
      process();
    });

    queue = new EventQueue(
      popSpy,
      enqueueSpy,
      () => {},
      () => {}
    );
    await queue.listen();
    runtime = new Node();
    builder = new LegacyBuilder("javascript");

    stream = new PassThrough();
    writeSpy = jest.spyOn(stream, "write");
  });

  afterEach(() => {
    writeSpy.mockClear();
    queueSize = 0;
    queue["kill"]();
  });

  it("should pop the latest event from queue", done => {
    initializeFn(`export default function() {}`).then(() => {
      spawn();

      queue["_complete"] = () => {
        expect(queueSize).toBe(0);
        done();
      };

      queue.enqueue(
        new event.Event({
          type: -1 as any,
          target: new event.Target({
            handler: "default",
            cwd: meta.cwd,
            context: new event.SchedulingContext({
              env: [],
              timeout: 60
            })
          })
        })
      );
    });
  });

  it("should preload the module top-level code during warm start before any event", async () => {
    // The module logs a sentinel at import time and reads an env var applied from
    // WARM_ENV. A cold worker only imports on an event; here no event is enqueued,
    // so seeing the sentinel proves the warm worker pre-loaded before blocking.
    await initializeFn(
      `console.log("PRELOADED::" + process.env.WARM_MARK); export default function() {}`
    );

    const out = new PassThrough();
    const preloaded = new Promise<void>(resolve => {
      let buf = "";
      out.on("data", d => {
        buf += d.toString();
        if (buf.includes("PRELOADED::hello")) {
          resolve();
        }
      });
    });

    const worker = spawnWarm(out, {WARM_MARK: "hello"});

    await preloaded;

    // the pre-loaded module is cache-warm, so an event still runs the handler and completes
    const completed = new Promise<void>(resolve => {
      queue["_complete"] = () => resolve();
    });

    queue.enqueue(
      new event.Event({
        type: -1 as any,
        target: new event.Target({
          handler: "default",
          cwd: meta.cwd,
          context: new event.SchedulingContext({env: [], timeout: 60})
        })
      })
    );

    await completed;
    await worker.kill();
  });

  it("should exit abnormally when worker id was not set", async () => {
    expect(await spawn(stream, "").catch(e => e)).toBe(126);
    expect(writeSpy.mock.calls.map(args => args[0].toString())).toEqual([
      "Environment variable WORKER_ID was not set.\n"
    ]);
  });

  it("should exit abnormally when grpc address was not set", async () => {
    const address = process.env.FUNCTION_GRPC_ADDRESS;
    delete process.env.FUNCTION_GRPC_ADDRESS;

    expect(await spawn(stream, "").catch(e => e)).toBe(126);
    expect(writeSpy.mock.calls.map(args => args[0].toString())).toEqual([
      "Environment variable FUNCTION_GRPC_ADDRESS was not set.\n"
    ]);

    process.env.FUNCTION_GRPC_ADDRESS = address;
  });

  it("should exit abnormally if it can not find the exported handler", async () => {
    await initializeFn(`export const exists = ''`);

    const ev = new event.Event({
      type: -1 as any,
      target: new event.Target({
        cwd: meta.cwd,
        handler: "shouldhaveexisted",
        context: new event.SchedulingContext({
          env: [],
          timeout: 60
        })
      })
    });
    queue.enqueue(ev);

    await expect(spawn(stream)).rejects.toEqual(126);
    expect(writeSpy.mock.calls.map(args => args[0].toString())).toEqual([
      "This function does not export any symbol named 'shouldhaveexisted'.\n"
    ]);
  });

  it("should exit abnormally if the exported symbol is not a function", async () => {
    await initializeFn(`export const notafunction = ''`);

    const ev = new event.Event({
      type: -1 as any,
      target: new event.Target({
        cwd: meta.cwd,
        handler: "notafunction",
        context: new event.SchedulingContext({
          env: [],
          timeout: 60
        })
      })
    });
    queue.enqueue(ev);

    await expect(spawn(stream)).rejects.toEqual(126);
    expect(writeSpy.mock.calls.map(args => args[0].toString())).toEqual([
      "This function does export a symbol named 'notafunction' but it is not a function.\n"
    ]);
  });

  it("should redirect output to stream", done => {
    initializeFn(`export default function() {
      console.log('this should appear in the logs');
      console.warn('this also should appear in the logs');
    }`).then(() => {
      spawn(stream);

      queue["_complete"] = () => {
        expect(writeSpy).toHaveBeenCalledTimes(2);
        expect(writeSpy.mock.calls.map(args => args[0].toString())).toEqual([
          "this should appear in the logs\n",
          "this also should appear in the logs\n"
        ]);
        done();
      };

      queue.enqueue(
        new event.Event({
          type: -1 as any,
          target: new event.Target({
            cwd: meta.cwd,
            handler: "default",
            context: new event.SchedulingContext({
              env: [],
              timeout: 60
            })
          })
        })
      );
    });
  });

  describe("async handlers of non-http events", () => {
    function enqueueHandler(handler: string) {
      queue.enqueue(
        new event.Event({
          type: -1 as any,
          target: new event.Target({
            cwd: meta.cwd,
            handler,
            context: new event.SchedulingContext({env: [], timeout: 60})
          })
        })
      );
    }

    function completion() {
      return new Promise<boolean>(resolve => {
        queue["_complete"] = (_event: string, succedded: boolean) => resolve(succedded);
      });
    }

    it("should report completion only after the returned promise resolves", async () => {
      await initializeFn(`
      export async function slow() {
        console.log("started");
        await new Promise(resolve => setTimeout(resolve, 500));
        console.log("finished");
      }`);

      const completed = completion();
      const startedAt = Date.now();
      spawn(stream).catch(() => {});
      enqueueHandler("slow");

      expect(await completed).toBe(true);
      expect(Date.now() - startedAt).toBeGreaterThanOrEqual(500);
      expect(writeSpy.mock.calls.map(args => args[0].toString())).toEqual([
        "started\n",
        "finished\n"
      ]);
    });

    it("should report a rejected promise as failed, log it and keep the worker alive", async () => {
      await initializeFn(`
      export async function failing() {
        await new Promise(resolve => setTimeout(resolve, 100));
        throw new Error("rejected after await");
      }
      export function healthy() {}`);

      let exited = false;
      spawn(stream)
        .catch(() => {})
        .finally(() => (exited = true));

      const failed = completion();
      enqueueHandler("failing");
      expect(await failed).toBe(false);

      await new Promise(resolve => setTimeout(resolve, 500));
      expect(writeSpy.mock.calls.map(args => args[0].toString()).join("")).toContain(
        "rejected after await"
      );
      expect(exited).toBe(false);

      const succeeded = completion();
      enqueueHandler("healthy");
      expect(await succeeded).toBe(true);
    });

    it("should not wait for a promise the handler does not return", async () => {
      await initializeFn(`
      export function detached() {
        new Promise(resolve => setTimeout(resolve, 2000)).then(() => console.log("late"));
      }`);

      const completed = completion();
      const startedAt = Date.now();
      spawn(stream).catch(() => {});
      enqueueHandler("detached");

      expect(await completed).toBe(true);
      expect(Date.now() - startedAt).toBeLessThan(2000);
    });
  });

  it("should be able access to prebuilt env variables", () => {
    process.env.DATABASE_URI = "mongodb://test";
    process.env.DATABASE_NAME = "testingdb";
    process.env.REPLICA_SET = "repl";
    process.env.HOME = os.homedir();
    initializeFn(`
    export default function() {
      const {
        ENTRYPOINT,
        HOME,
        RUNTIME,
        __INTERNAL__SPICA__MONGOURL__: url,
        __INTERNAL__SPICA__MONGODBNAME__: dbName,
        __INTERNAL__SPICA__MONGOREPL__: repl
      } = process.env;
      if (
        ENTRYPOINT == "index" &&
        HOME &&
        RUNTIME == "node" &&
        url == "mongodb://test" &&
        dbName == "testingdb" &&
        repl == "repl"
      ) {
        process.exit(4);
      }
    }`).then(() => {
      const ev = new event.Event({
        type: -1 as any,
        target: new event.Target({
          cwd: meta.cwd,
          handler: "default",
          context: new event.SchedulingContext({
            env: [],
            timeout: 60
          })
        })
      });
      queue.enqueue(ev);

      spawn()
        .then(exitCode => {
          expect(exitCode).toBe(4);
        })
        .catch(e => e);
    });
  });

  it("should set env variables from scheduling context", async () => {
    await initializeFn(`
    export function env() {
      if (process.env.SET_FROM_CTX == "true" && process.env.TIMEOUT == "60") {
        process.exit(4);
      }
    }`);

    const ev = new event.Event({
      type: -1 as any,
      target: new event.Target({
        cwd: meta.cwd,
        handler: "env",
        context: new event.SchedulingContext({
          env: [new event.SchedulingContext.Env({key: "SET_FROM_CTX", value: "true"})],
          timeout: 60
        })
      })
    });
    queue.enqueue(ev);

    const exitCode = await spawn().catch(e => e);

    expect(exitCode).toBe(4);
  });

  describe("cjs interop", () => {
    beforeEach(() => {
      builder = new LegacyBuilder("typescript", {
        tsCompilerPath: process.env.FUNCTION_TS_COMPILER_PATH
      });
    });

    it("should work with default handler", async () => {
      await initializeFn(`
      declare var process;
      export default function() {
        process.exit(4);
      }`);
      queue.enqueue(
        new event.Event({
          type: -1 as any,
          target: new event.Target({
            handler: "default",
            cwd: meta.cwd,
            context: new event.SchedulingContext({
              env: [],
              timeout: 60
            })
          })
        })
      );
      const exitCode = await spawn().catch(e => e);
      expect(exitCode).toBe(4);
    });

    it("should work with custom handler", async () => {
      await initializeFn(`
      declare var process;
      export function test() {
        process.exit(4);
      }`);
      queue.enqueue(
        new event.Event({
          type: -1 as any,
          target: new event.Target({
            handler: "test",
            cwd: meta.cwd,
            context: new event.SchedulingContext({
              env: [],
              timeout: 60
            })
          })
        })
      );
      const exitCode = await spawn().catch(e => e);
      expect(exitCode).toBe(4);
    });
  });

  describe("rollup bundle", () => {
    beforeEach(() => {
      builder = new RollupBuilder("typescript", {
        workerPath: process.env.FUNCTION_ROLLUP_WORKER_PATH
      });
    });

    afterEach(() => builder.kill());

    // "mongodb" is one of the packages the bundler always leaves external, so it also proves
    // such an import still resolves from the function's own node_modules at runtime.
    it("should run a function bundled with its local imports and an external dependency", async () => {
      meta.entrypoints = builder.description.entrypoints;
      meta.cwd = FunctionTestBed.initialize(
        `import {offset} from "./codes.js";
        import {base} from "mongodb";
        declare var process;
        export function test() {
          process.exit(base + offset);
        }`,
        meta
      );
      fs.writeFileSync(path.join(meta.cwd, "codes.ts"), `export const offset = 1;`);

      const external = path.join(meta.cwd, "node_modules", "mongodb");
      fs.mkdirSync(external, {recursive: true});
      fs.writeFileSync(
        path.join(external, "package.json"),
        `{"name": "mongodb", "version": "1.0.0", "type": "module", "main": "index.js", "types": "index.d.ts"}`
      );
      fs.writeFileSync(path.join(external, "index.js"), `export const base = 3;`);
      fs.writeFileSync(path.join(external, "index.d.ts"), `export declare const base: number;`);

      await builder.build(meta);

      queue.enqueue(
        new event.Event({
          type: -1 as any,
          target: new event.Target({
            handler: "test",
            cwd: meta.cwd,
            context: new event.SchedulingContext({
              env: [],
              timeout: 60
            })
          })
        })
      );

      const exitCode = await spawn().catch(e => e);
      expect(exitCode).toBe(4);
    });
  });

  describe("http", () => {
    let httpQueue: HttpQueue;

    beforeEach(() => {
      queue.drain();
      httpQueue = new HttpQueue();
      queue.addQueue(httpQueue);
      queue.listen();
    });

    it("should pop from the queue", done => {
      initializeFn(`export default function() {}`).then(() => {
        const ev = new event.Event({
          type: event.Type.HTTP,
          target: new event.Target({
            cwd: meta.cwd,
            handler: "default",
            context: new event.SchedulingContext({
              env: [],
              timeout: 60
            })
          })
        });
        queue.enqueue(ev);

        const request = new Http.Request();
        httpQueue.enqueue(ev.id, request, undefined);

        expect(httpQueue.size).toBe(1);
        expect(queueSize).toBe(1);

        queue["_complete"] = () => {
          // It gets deleted after the response is completed
          expect(httpQueue.size).toBe(0);
          expect(queueSize).toBe(0);
          done();
        };

        spawn();
      });
    });

    it("should pass request to fn", async () => {
      await initializeFn(`
      export default function(req) {
        if ( req.headers.get('content-type') == 'application/json' ) {
          process.exit(4);
        }
      }`);

      const ev = new event.Event({
        type: event.Type.HTTP,
        target: new event.Target({
          cwd: meta.cwd,
          handler: "default",
          context: new event.SchedulingContext({
            env: [],
            timeout: 60
          })
        })
      });

      queue.enqueue(ev);

      const request = new Http.Request({
        headers: [new Http.Header({key: "content-type", value: "application/json"})]
      });
      httpQueue.enqueue(ev.id, request, undefined);

      const exitCode = await spawn().catch(e => e);
      expect(exitCode).toBe(4);
    });

    it("should add the correlation headers of the request to the calls fn makes", async () => {
      const received: http.IncomingHttpHeaders[] = [];
      const server = http.createServer((req, res) => {
        received.push(req.headers);
        res.end("ok");
      });
      await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
      const {port} = server.address() as AddressInfo;

      await initializeFn(`
      export default async function() {
        await fetch("http://127.0.0.1:${port}/");
        process.exit(4);
      }`);

      const ev = new event.Event({
        type: event.Type.HTTP,
        target: new event.Target({
          cwd: meta.cwd,
          handler: "default",
          context: new event.SchedulingContext({
            env: [],
            timeout: 60
          })
        })
      });

      queue.enqueue(ev);

      const request = new Http.Request({
        headers: [
          new Http.Header({
            key: "x-spica-request-id",
            value: "11111111-2222-3333-4444-555555555555"
          }),
          new Http.Header({key: "x-spica-hop-id", value: "abcdef0123456789"})
        ]
      });
      httpQueue.enqueue(ev.id, request, undefined);

      const exitCode = await spawn().catch(e => e);
      server.close();

      expect(exitCode).toBe(4);
      expect(received).toHaveLength(1);
      expect(received[0]["x-spica-request-id"]).toBe("11111111-2222-3333-4444-555555555555");
      expect(received[0]["x-spica-parent-hop-id"]).toBe("abcdef0123456789");
    });

    it("should add the trace context of the request to the calls fn makes", async () => {
      const received: http.IncomingHttpHeaders[] = [];
      const server = http.createServer((req, res) => {
        received.push(req.headers);
        res.end("ok");
      });
      await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
      const {port} = server.address() as AddressInfo;

      await initializeFn(`
      export default async function() {
        await fetch("http://127.0.0.1:${port}/");
        process.exit(4);
      }`);

      const ev = new event.Event({
        type: event.Type.HTTP,
        target: new event.Target({
          cwd: meta.cwd,
          handler: "default",
          context: new event.SchedulingContext({
            env: [],
            timeout: 60
          })
        })
      });

      queue.enqueue(ev);

      const traceparent = "00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-01";
      const request = new Http.Request({
        headers: [
          new Http.Header({
            key: "x-spica-request-id",
            value: "11111111-2222-3333-4444-555555555555"
          }),
          new Http.Header({key: "x-spica-hop-id", value: "abcdef0123456789"}),
          new Http.Header({key: "traceparent", value: traceparent}),
          new Http.Header({key: "tracestate", value: "vendor=value"})
        ]
      });
      httpQueue.enqueue(ev.id, request, undefined);

      const exitCode = await spawn().catch(e => e);
      server.close();

      expect(exitCode).toBe(4);
      expect(received).toHaveLength(1);
      expect(received[0]["traceparent"]).toBe(traceparent);
      expect(received[0]["tracestate"]).toBe("vendor=value");
    });

    it("should not add a second trace context when the function instrumentation already did", async () => {
      const received: http.IncomingHttpHeaders[] = [];
      const server = http.createServer((req, res) => {
        received.push(req.headers);
        res.end("ok");
      });
      await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
      const {port} = server.address() as AddressInfo;
      const own = "00-11111111111111111111111111111111-2222222222222222-01";

      await initializeFn(`
      import diagnosticsChannel from "diagnostics_channel";
      diagnosticsChannel.subscribe("undici:request:create", message => message.request.addHeader("traceparent", "${own}"));
      export default async function() {
        await fetch("http://127.0.0.1:${port}/");
        process.exit(4);
      }`);

      const ev = new event.Event({
        type: event.Type.HTTP,
        target: new event.Target({
          cwd: meta.cwd,
          handler: "default",
          context: new event.SchedulingContext({
            env: [],
            timeout: 60
          })
        })
      });

      queue.enqueue(ev);

      const request = new Http.Request({
        headers: [
          new Http.Header({
            key: "x-spica-request-id",
            value: "11111111-2222-3333-4444-555555555555"
          }),
          new Http.Header({key: "x-spica-hop-id", value: "abcdef0123456789"}),
          new Http.Header({
            key: "traceparent",
            value: "00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-01"
          })
        ]
      });
      httpQueue.enqueue(ev.id, request, undefined);

      const exitCode = await spawn().catch(e => e);
      server.close();

      expect(exitCode).toBe(4);
      expect(received).toHaveLength(1);
      expect(received[0]["traceparent"]).toBe(own);
    });

    it("should pass the ip resolved by the api to fn", async () => {
      await initializeFn(`
      export default function(req) {
        if ( req.ip == '1.2.3.4' && req.headers.get('x-forwarded-for') == '6.6.6.6' ) {
          process.exit(4);
        }
      }`);

      const ev = new event.Event({
        type: event.Type.HTTP,
        target: new event.Target({
          cwd: meta.cwd,
          handler: "default",
          context: new event.SchedulingContext({
            env: [],
            timeout: 60
          })
        })
      });

      queue.enqueue(ev);

      const request = new Http.Request({
        ip: "1.2.3.4",
        headers: [new Http.Header({key: "x-forwarded-for", value: "6.6.6.6"})]
      });
      httpQueue.enqueue(ev.id, request, undefined);

      const exitCode = await spawn().catch(e => e);
      expect(exitCode).toBe(4);
    });

    it("should pass response to fn", async () => {
      await initializeFn(`
      export default function(req, res) {
        if ( res ) {
          process.exit(4);
        }
      }`);

      const ev = new event.Event({
        type: event.Type.HTTP,
        target: new event.Target({
          cwd: meta.cwd,
          handler: "default",
          context: new event.SchedulingContext({
            env: [],
            timeout: 60
          })
        })
      });
      queue.enqueue(ev);

      const request = new Http.Request();
      httpQueue.enqueue(ev.id, request, undefined);

      const exitCode = await spawn().catch(e => e);

      expect(exitCode).toBe(4);
    });

    it("should send the response", done => {
      initializeFn(`export default function(req, res) {
        res.send({ oughtToSerialize: true  });
      }`).then(() => {
        const ev = new event.Event({
          type: event.Type.HTTP,
          target: new event.Target({
            cwd: meta.cwd,
            handler: "default",
            context: new event.SchedulingContext({
              env: [],
              timeout: 60
            })
          })
        });

        const serverResponse = {
          writeHead: jest.fn(),
          end: jest.fn((_, __, callback) => {
            callback();
            expect(serverResponse.end).toHaveBeenCalledTimes(1);
            done();
          })
        };

        spawn();

        queue.enqueue(ev);
        httpQueue.enqueue(ev.id, new Http.Request(), serverResponse as any);
      });
    });

    it("should send response for handler which contains unhandled promise rejection", done => {
      initializeFn(`export default function(req, res) {
        return Promise.reject("FAILED")
      }`).then(() => {
        const ev = new event.Event({
          type: event.Type.HTTP,
          target: new event.Target({
            cwd: meta.cwd,
            handler: "default",
            context: new event.SchedulingContext({
              env: [],
              timeout: 60
            })
          })
        });

        const serverResponse = {
          writeHead: jest.fn(),
          end: jest.fn((_, __, callback) => {
            callback();
            expect(serverResponse.end).toHaveBeenCalledTimes(1);
            done();
          })
        };

        spawn(new PassThrough());

        queue.enqueue(ev);
        httpQueue.enqueue(ev.id, new Http.Request(), serverResponse as any);
      });
    });

    it("should send the response from the returned value", done => {
      initializeFn(`export default function(req, res) {
        return {worksViaReturn: true};
      }`).then(() => {
        const ev = new event.Event({
          type: event.Type.HTTP,
          target: new event.Target({
            cwd: meta.cwd,
            handler: "default",
            context: new event.SchedulingContext({
              env: [],
              timeout: 60
            })
          })
        });

        const serverResponse = {
          writeHead: jest.fn(),
          end: jest.fn((_, __, callback) => callback())
        };

        queue["_complete"] = () => {
          expect(serverResponse.end.mock.calls.map(args => args[0].toString())).toEqual([
            JSON.stringify({worksViaReturn: true})
          ]);
          done();
        };

        spawn();

        queue.enqueue(ev);
        httpQueue.enqueue(ev.id, new Http.Request(), serverResponse as any);
      });
    });

    it("should not send the response from the returned value if the response has been sent already", done => {
      initializeFn(`export default function(req, res) {
        res.send({hasBeenSentViaSend: true});
        return {worksViaReturn: true};
      }`).then(() => {
        const ev = new event.Event({
          type: event.Type.HTTP,
          target: new event.Target({
            cwd: meta.cwd,
            handler: "default",
            context: new event.SchedulingContext({
              env: [],
              timeout: 60
            })
          })
        });

        const serverResponse = {
          writeHead: jest.fn(),
          end: jest.fn((_, __, callback) => {
            callback();
            expect(serverResponse.end.mock.calls.map(args => args[0].toString())).toEqual([
              JSON.stringify({hasBeenSentViaSend: true})
            ]);
            done();
          })
        };

        spawn();

        queue.enqueue(ev);
        httpQueue.enqueue(ev.id, new Http.Request(), serverResponse as any);
      });
    });

    describe("request bodies and handler failures", () => {
      async function invoke(index: string, contentType: string, body: string) {
        await initializeFn(index);

        const ev = new event.Event({
          type: event.Type.HTTP,
          target: new event.Target({
            cwd: meta.cwd,
            handler: "default",
            context: new event.SchedulingContext({env: [], timeout: 60})
          })
        });

        const sent = {status: undefined as number, body: undefined as any};
        const serverResponse = {
          writeHead: jest.fn(status => (sent.status = status)),
          end: jest.fn((chunk, _, callback) => {
            sent.body = JSON.parse(chunk.toString());
            callback();
          })
        };

        const completion = new Promise<boolean>(resolve => {
          queue["_complete"] = (_event: string, succedded: boolean) => resolve(succedded);
        });

        queue.enqueue(ev);
        httpQueue.enqueue(
          ev.id,
          new Http.Request({
            headers: [new Http.Header({key: "content-type", value: contentType})],
            body: new Uint8Array(Buffer.from(body))
          }),
          serverResponse as any
        );

        const worker = runtime.spawn({
          id: String(++id),
          env: {},
          entrypointPath: process.env.FUNCTION_SPAWN_ENTRYPOINT_PATH
        });
        worker.attach(stream, stream);

        const succedded = await completion;
        await worker.kill();
        return {...sent, succedded};
      }

      const echo = `export default function(req) { return {body: req.body}; }`;

      it("should pass an empty object for an empty json body", async () => {
        expect(await invoke(echo, "application/json", "")).toEqual({
          status: 200,
          body: {body: {}},
          succedded: true
        });
      });

      it("should respond 400 to a malformed json body without calling the handler", async () => {
        const result = await invoke(echo, "application/json", `{"name":`);

        expect(result.status).toBe(400);
        expect(result.body).toEqual({
          statusCode: 400,
          error: "Bad Request",
          message: expect.stringContaining("SyntaxError")
        });
        expect(result.succedded).toBe(false);
      });

      it("should respond 400 to a malformed multipart body", async () => {
        const result = await invoke(
          echo,
          "multipart/form-data; boundary=b",
          "--b\r\nContent-Disposition\r\n\r\nvalue\r\n--b--\r\n"
        );

        expect(result.status).toBe(400);
        expect(result.succedded).toBe(false);
      });

      it("should respond 500 when a handler throws synchronously", async () => {
        const result = await invoke(
          `export default function() { throw new Error("boom"); }`,
          "application/json",
          "{}"
        );

        expect(result).toEqual({
          status: 500,
          body: {statusCode: 500, error: "Internal Server Error", message: "Error: boom"},
          succedded: false
        });
      });
    });
  });

  describe("database", () => {
    let databaseQueue: DatabaseQueue;

    beforeEach(() => {
      queue.drain();
      databaseQueue = new DatabaseQueue();
      queue.addQueue(databaseQueue);
      queue.listen();
    });

    it("should pop from the queue", done => {
      initializeFn(`export default function() {}`).then(() => {
        const ev = new event.Event({
          type: event.Type.DATABASE,
          target: new event.Target({
            cwd: meta.cwd,
            handler: "default",
            context: new event.SchedulingContext({
              env: [],
              timeout: 60
            })
          })
        });

        queue["_complete"] = () => {
          expect(databaseQueue.size).toBe(0);
          done();
        };

        queue.enqueue(ev);

        const change = new Database.Change();
        databaseQueue.enqueue(ev.id, change);

        expect(databaseQueue.size).toBe(1);

        spawn();
      });
    });

    it("should pass change to fn", async () => {
      await initializeFn(`
      export default function(change) {
        if ( change.kind == 'insert' && change.collection == 'test') {
          process.exit(4);
        }
      }`);
      const ev = new event.Event({
        type: event.Type.DATABASE,
        target: new event.Target({
          cwd: meta.cwd,
          handler: "default",
          context: new event.SchedulingContext({
            env: [],
            timeout: 60
          })
        })
      });
      queue.enqueue(ev);

      const change = new Database.Change({
        kind: Database.Change.Kind.INSERT,
        collection: "test"
      });
      databaseQueue.enqueue(ev.id, change);

      const exitCode = await spawn().catch(e => e);

      expect(exitCode).toBe(4);
    });
  });

  describe("rabbitmq", () => {
    let rabbitmqQueue: RabbitMQQueue;
    let channel: {ack: jest.Mock; nack: jest.Mock; reject: jest.Mock};

    async function enqueueMessage() {
      const ev = new event.Event({
        type: event.Type.RABBITMQ,
        target: new event.Target({
          cwd: meta.cwd,
          handler: "default",
          context: new event.SchedulingContext({
            env: [],
            timeout: 60
          })
        })
      });
      queue.enqueue(ev);

      rabbitmqQueue.enqueue(
        ev.id,
        new RabbitMQ.Message({
          content: Buffer.from("hello"),
          fields: JSON.stringify({deliveryTag: 5, routingKey: "key"}),
          properties: JSON.stringify({headers: {binary: Buffer.from("abc")}})
        }),
        {channel: channel as any, deliveryTag: 5}
      );
    }

    beforeEach(() => {
      queue.drain();
      rabbitmqQueue = new RabbitMQQueue();
      queue.addQueue(rabbitmqQueue);
      queue.listen();
      channel = {ack: jest.fn(), nack: jest.fn(), reject: jest.fn()};
    });

    it("should pass the message with its binary headers restored", async () => {
      await initializeFn(`
      export default function(message) {
        const isExpected =
          message.content.toString() == "hello" &&
          message.fields.routingKey == "key" &&
          Buffer.isBuffer(message.properties.headers.binary) &&
          message.properties.headers.binary.toString() == "abc";
        if (isExpected) {
          process.exit(4);
        }
      }`);
      await enqueueMessage();

      const exitCode = await spawn().catch(e => e);

      expect(exitCode).toBe(4);
    });

    it("should let the handler await the ack", async () => {
      await initializeFn(`
      export default async function(message, channel) {
        await channel.ack(message);
        process.exit(4);
      }`);
      await enqueueMessage();

      const exitCode = await spawn().catch(e => e);

      expect(exitCode).toBe(4);
      expect(channel.ack).toHaveBeenCalledWith({fields: {deliveryTag: 5}}, false);
      expect(rabbitmqQueue.pendingDeliveries).toBe(0);
    });

    it("should reject when the message is settled twice", async () => {
      await initializeFn(`
      export default async function(message, channel) {
        await channel.nack(message, false, false);
        try {
          await channel.ack(message);
        } catch (error) {
          if (error.message.includes("No unsettled delivery")) {
            process.exit(4);
          }
        }
      }`);
      await enqueueMessage();

      const exitCode = await spawn().catch(e => e);

      expect(exitCode).toBe(4);
      expect(channel.nack).toHaveBeenCalledWith({fields: {deliveryTag: 5}}, false, false);
      expect(channel.ack).not.toHaveBeenCalled();
    });
  });

  describe("rabbitmq stream", () => {
    let rabbitmqQueue: RabbitMQQueue;
    let consumer: {storeOffset: jest.Mock};

    async function enqueueMessage() {
      const ev = new event.Event({
        type: event.Type.RABBITMQ,
        target: new event.Target({
          cwd: meta.cwd,
          handler: "default",
          context: new event.SchedulingContext({
            env: [],
            timeout: 60
          })
        })
      });
      queue.enqueue(ev);

      rabbitmqQueue.enqueue(
        ev.id,
        new RabbitMQ.Message({
          mode: "stream",
          content: Buffer.from("hello"),
          stream: JSON.stringify({
            offset: "7",
            applicationProperties: {region: "eu"}
          }),
          consumer: "token"
        }),
        {token: "token", consumer}
      );
    }

    beforeEach(() => {
      queue.drain();
      rabbitmqQueue = new RabbitMQQueue();
      queue.addQueue(rabbitmqQueue);
      queue.listen();
      consumer = {storeOffset: jest.fn().mockResolvedValue(undefined)};
    });

    it("should pass the message with a bigint offset and a buffer content", async () => {
      await initializeFn(`
      export default function(message) {
        const isExpected =
          typeof message.offset == "bigint" &&
          message.offset == 7n &&
          Buffer.isBuffer(message.content) &&
          message.content.toString() == "hello" &&
          message.applicationProperties.region == "eu";
        if (isExpected) {
          process.exit(4);
        }
      }`);
      await enqueueMessage();

      const exitCode = await spawn().catch(e => e);

      expect(exitCode).toBe(4);
    });

    it("should let the handler await the offset storage", async () => {
      await initializeFn(`
      export default async function(message, consumer) {
        await consumer.storeOffset();
        process.exit(4);
      }`);
      await enqueueMessage();

      const exitCode = await spawn().catch(e => e);

      expect(exitCode).toBe(4);
      expect(consumer.storeOffset).toHaveBeenCalledWith(7n);
    });
  });

  describe("firehose", () => {
    let firehoseQueue: FirehoseQueue;

    beforeEach(() => {
      queue.drain();
      firehoseQueue = new FirehoseQueue();
      queue.addQueue(firehoseQueue);
      queue.listen();
    });

    it("pop from the queue", async () => {
      await initializeFn(`
      export default function({socket, pool}, message) {
        if (
          socket.remoteAddress == "[::1]" &&
          socket.id == "1" &&
          pool.size == 21 &&
          message.name == "test" &&
          message.data == "test"
        ) {
          process.exit(4);
        }
      }`);

      const ev = new event.Event({
        type: event.Type.FIREHOSE,
        target: new event.Target({
          cwd: meta.cwd,
          handler: "default",
          context: new event.SchedulingContext({
            env: [],
            timeout: 60
          })
        })
      });
      queue.enqueue(ev);

      firehoseQueue.enqueue(
        ev.id,
        new Firehose.Message.Incoming({
          client: new Firehose.ClientDescription({
            id: "1",
            remoteAddress: "[::1]"
          }),
          message: new Firehose.Message({name: "test", data: JSON.stringify("test")}),
          pool: new Firehose.PoolDescription({size: 21})
        })
      );

      const exitCode = await spawn().catch(r => r);
      expect(exitCode).toBe(4);
    });

    it("should send message to socket", done => {
      initializeFn(`export default function({socket, pool}, message) {
        socket.send('test', 'thisisthedata');
      }`).then(() => {
        const ev = new event.Event({
          type: event.Type.FIREHOSE,
          target: new event.Target({
            cwd: meta.cwd,
            handler: "default",
            context: new event.SchedulingContext({
              env: [],
              timeout: 60
            })
          })
        });

        queue["_complete"] = () => {
          expect(socketSpy.send).toHaveBeenCalledTimes(1);
          expect(socketSpy.send.mock.calls[0][0]).toBe(`{"name":"test","data":"thisisthedata"}`);
          done();
        };

        queue.enqueue(ev);

        const socketSpy = {
          send: jest.fn(),
          readyState: 1
        };

        const msg = new Firehose.Message.Incoming({
          client: new Firehose.ClientDescription({
            id: "1",
            remoteAddress: "[::1]"
          }),
          message: new Firehose.Message({name: "connection"}),
          pool: new Firehose.PoolDescription({size: 21})
        });

        firehoseQueue.enqueue(ev.id, msg);
        firehoseQueue.setSocket(msg, socketSpy as unknown as WebSocket);

        spawn();
      });
    });

    it("should close the socket connection", done => {
      initializeFn(`export default function({socket, pool}, message) {
        socket.close();
      }`).then(() => {
        const ev = new event.Event({
          type: event.Type.FIREHOSE,
          target: new event.Target({
            cwd: meta.cwd,
            handler: "default",
            context: new event.SchedulingContext({
              env: [],
              timeout: 60
            })
          })
        });

        queue["_complete"] = () => {
          expect(socketSpy.close).toHaveBeenCalledTimes(1);
          done();
        };

        queue.enqueue(ev);

        const socketSpy = {
          close: jest.fn(),
          readyState: 1
        };

        const msg = new Firehose.Message.Incoming({
          client: new Firehose.ClientDescription({
            id: "1",
            remoteAddress: "[::1]"
          }),
          message: new Firehose.Message({name: "connection"}),
          pool: new Firehose.PoolDescription({size: 21})
        });
        firehoseQueue.enqueue(ev.id, msg);
        firehoseQueue.setSocket(msg, socketSpy as unknown as WebSocket);

        spawn();
      });
    });

    it("should send message to all sockets", done => {
      initializeFn(`export default function({socket, pool}, message) {
        pool.send('test', 'thisisthedata');
      }`).then(() => {
        const ev = new event.Event({
          type: event.Type.FIREHOSE,
          target: new event.Target({
            cwd: meta.cwd,
            handler: "default",
            context: new event.SchedulingContext({
              env: [],
              timeout: 60
            })
          })
        });

        queue["_complete"] = () => {
          expect(firstSocket.send).toHaveBeenCalledTimes(1);
          expect(firstSocket.send.mock.calls[0][0]).toBe(`{"name":"test","data":"thisisthedata"}`);
          expect(secondSocket.send).toHaveBeenCalledTimes(1);
          expect(secondSocket.send.mock.calls[0][0]).toBe(`{"name":"test","data":"thisisthedata"}`);
          done();
        };

        queue.enqueue(ev);

        const pool = new Firehose.PoolDescription({size: 21}),
          message = new Firehose.Message({name: "connection"});

        const msg1 = new Firehose.Message.Incoming({
          client: new Firehose.ClientDescription({
            id: "1",
            remoteAddress: "[::1]"
          }),
          message,
          pool
        });

        const firstSocket = {
          send: jest.fn(),
          readyState: 1
        };
        firehoseQueue.enqueue(ev.id, msg1);
        firehoseQueue.setSocket(msg1, firstSocket as unknown as WebSocket);

        const msg2 = new Firehose.Message.Incoming({
          client: new Firehose.ClientDescription({
            id: "2",
            remoteAddress: "[::1]"
          }),
          message,
          pool
        });
        const secondSocket = {
          send: jest.fn(),
          readyState: 1
        };
        firehoseQueue.enqueue(ev.id, msg2);
        firehoseQueue.setSocket(msg2, secondSocket as unknown as WebSocket);

        spawn();
      });
    });
  });
});
