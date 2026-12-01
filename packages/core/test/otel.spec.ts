import {AsyncLocalStorage} from "async_hooks";
import express from "express";
import http from "http";
import {AddressInfo} from "net";
import {
  Context,
  ContextManager,
  ROOT_CONTEXT,
  TextMapGetter,
  TextMapPropagator,
  TextMapSetter,
  context,
  propagation,
  trace
} from "@opentelemetry/api";
import {
  currentTraceContextHeaders,
  currentTraceId,
  runWithTraceContext,
  setActiveSpanAttributes
} from "@spica-server/core-trace";
import {createHttpTracker} from "@spica-server/core-http-tracker";

const TRACE_ID = "0af7651916cd43dd8448eb211c80319c";
const SPAN_ID = "b7ad6b7169203331";
const TRACEPARENT = `00-${TRACE_ID}-${SPAN_ID}-01`;

class AsyncLocalContextManager implements ContextManager {
  private storage = new AsyncLocalStorage<Context>();
  active() {
    return this.storage.getStore() ?? ROOT_CONTEXT;
  }
  with<A extends unknown[], F extends (...args: A) => ReturnType<F>>(
    ctx: Context,
    fn: F,
    thisArg?: ThisParameterType<F>,
    ...args: A
  ): ReturnType<F> {
    return this.storage.run(ctx, () => fn.call(thisArg, ...args));
  }
  bind<T>(_: Context, target: T) {
    return target;
  }
  enable() {
    return this;
  }
  disable() {
    this.storage.disable();
    return this;
  }
}

class TraceparentPropagator implements TextMapPropagator {
  inject(ctx: Context, carrier: unknown, setter: TextMapSetter) {
    const span = trace.getSpan(ctx)?.spanContext();
    if (span) {
      setter.set(carrier, "traceparent", `00-${span.traceId}-${span.spanId}-0${span.traceFlags}`);
    }
  }
  extract(ctx: Context, carrier: unknown, getter: TextMapGetter) {
    const [, traceId, spanId, flags] = String(getter.get(carrier, "traceparent") ?? "").split("-");
    return traceId && spanId
      ? trace.setSpan(
          ctx,
          trace.wrapSpanContext({traceId, spanId, traceFlags: Number(flags), isRemote: true})
        )
      : ctx;
  }
  fields() {
    return ["traceparent"];
  }
}

describe("OpenTelemetry trace context helpers", () => {
  beforeAll(() => {
    context.setGlobalContextManager(new AsyncLocalContextManager());
    propagation.setGlobalPropagator(new TraceparentPropagator());
  });

  afterAll(() => {
    context.disable();
    propagation.disable();
  });

  it("returns no headers and no trace id when nothing is active", () => {
    expect(currentTraceContextHeaders()).toEqual([]);
    expect(currentTraceId()).toBeUndefined();
  });

  it("activates the trace context of the given headers for the callback", () => {
    const seen = runWithTraceContext([{key: "traceparent", value: TRACEPARENT}], () => ({
      traceId: currentTraceId(),
      headers: currentTraceContextHeaders()
    }));

    expect(seen.traceId).toBe(TRACE_ID);
    expect(seen.headers).toEqual([{key: "traceparent", value: TRACEPARENT}]);
    expect(currentTraceId()).toBeUndefined();
  });

  it("runs the callback unchanged when the headers carry no trace context", () => {
    expect(runWithTraceContext([{key: "x-other", value: "1"}], () => currentTraceId())).toBe(
      undefined
    );
  });

  it("does nothing when setting attributes without an active span", () => {
    expect(() => setActiveSpanAttributes({"spica.request_id": "id"})).not.toThrow();
  });

  describe("access log", () => {
    let server: http.Server;
    const accessLog: string[] = [];

    afterEach(() => new Promise(resolve => server.close(resolve)));

    async function request(headers: Record<string, string>) {
      accessLog.length = 0;
      const tracker = createHttpTracker({
        accessLogs: true,
        accessLogsStream: {write: line => accessLog.push(String(line).trim())}
      });
      const app = express();
      app.use((req, _, next) => runWithTraceContext(currentHeaders(req.headers), next));
      app.use(tracker.handler);
      app.get("/things", (_, res) => res.end("ok"));
      server = http.createServer(app);
      await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
      await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/things`, {headers});
    }

    const currentHeaders = (headers: http.IncomingHttpHeaders) =>
      Object.entries(headers).map(([key, value]) => ({key, value: String(value)}));

    it("ends with the trace id of the active span", async () => {
      await request({traceparent: TRACEPARENT});

      expect(accessLog[0]).toMatch(new RegExp(`duration_ms=\\d+ trace_id=${TRACE_ID}$`));
    });

    it("writes a dash when there is no active span", async () => {
      await request({});

      expect(accessLog[0]).toMatch(/duration_ms=\d+ trace_id=-$/);
    });
  });
});
