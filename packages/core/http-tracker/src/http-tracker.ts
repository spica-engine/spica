import {
  HOP_ID_HEADER,
  REQUEST_ID_HEADER,
  currentTraceId,
  runWithTrace,
  setActiveSpanAttributes
} from "@spica-server/core-trace";
import type {IncomingMessage} from "http";
import type {RequestHandler} from "express";
import morgan from "morgan";
import {
  HopTrace,
  getHopTrace,
  readProxyRequestId,
  resolveHopTrace,
  setHopTrace
} from "./hop-trace.js";

export interface HttpTrackerOptions {
  accessLogs: boolean;
  accessLogsUrlFilter?: string;
  accessLogsStatusCodeFilter?: string;
  accessLogsStream?: {write(line: string): unknown};
  accessLogsProxyRequestIdHeader?: string;
}

export interface HttpTracker {
  handler: RequestHandler;
  getTrace(req: IncomingMessage): HopTrace | undefined;
}

const ACCESS_LOG_FORMAT =
  ':prefix :remote-addr - :remote-user [:date[clf]] ":method :url HTTP/:http-version" :status :res[content-length] ' +
  'auth=":auth" ' +
  "spica_request_id=:spica-request-id spica_hop_id=:spica-hop-id spica_parent_hop_id=:spica-parent-hop-id proxy_request_id=:proxy-request-id started_at=:started-at duration_ms=:total-time[0] trace_id=:trace-id";

const traceIds = new WeakMap<IncomingMessage, string>();

const UNSAFE_LABEL_CHARS = /[^\w.@:+-]/g;
const UNSAFE_HEADER_CHARS = /[^\w.@:+\-= ]/g;

function resolveAuthLabel(req: IncomingMessage & {user?: any; strategyType?: string}) {
  const header = String(req.headers.authorization ?? "");
  const user = req.user;
  const label = user && (user.identifier ?? user.username ?? user.name);
  if (typeof label !== "string" || !label) {
    const authenticationFailed = Boolean(header) && Boolean(req.strategyType) && !user;
    return authenticationFailed ? header.replace(UNSAFE_HEADER_CHARS, "_") : "-";
  }
  const scheme = header.split(" ")[0];
  return `${scheme ? scheme + ":" : ""}${label}`.replace(UNSAFE_LABEL_CHARS, "_").slice(0, 100);
}

function registerAccessLogTokens() {
  const token = (read: (trace: HopTrace) => string | undefined) => (req: IncomingMessage) => {
    const trace = getHopTrace(req);
    return (trace && read(trace)) ?? "-";
  };

  morgan.token("prefix", () => "access-log:");
  morgan.token("auth", (req: IncomingMessage) => resolveAuthLabel(req));
  morgan.token(
    "spica-request-id",
    token(trace => trace.requestId)
  );
  morgan.token(
    "spica-hop-id",
    token(trace => trace.hopId)
  );
  morgan.token(
    "spica-parent-hop-id",
    token(trace => trace.parentHopId)
  );
  morgan.token(
    "proxy-request-id",
    token(trace => trace.proxyRequestId)
  );
  morgan.token("trace-id", (req: IncomingMessage) => traceIds.get(req) ?? "-");
  morgan.token(
    "started-at",
    token(trace => trace.startedAt.toISOString())
  );
}

function createAccessLog(options: HttpTrackerOptions): RequestHandler {
  registerAccessLogTokens();
  const urlFilter = new RegExp(options.accessLogsUrlFilter ?? ".*");
  const statusCodeFilter = new RegExp(options.accessLogsStatusCodeFilter ?? ".*");
  return morgan(ACCESS_LOG_FORMAT, {
    stream: options.accessLogsStream,
    skip: (req, res) => !urlFilter.test(req.url) || !statusCodeFilter.test(String(res.statusCode))
  });
}

export function createHttpTracker(options: HttpTrackerOptions): HttpTracker {
  const accessLog = options.accessLogs ? createAccessLog(options) : undefined;
  const proxyRequestIdHeader = options.accessLogsProxyRequestIdHeader ?? "x-request-id";

  const handler: RequestHandler = (req, res, next) => {
    const tracked = getHopTrace(req);
    if (tracked) {
      return runWithTrace(tracked, next);
    }

    const trace = resolveHopTrace(req.headers);
    trace.proxyRequestId = readProxyRequestId(req.headers, proxyRequestIdHeader);
    setHopTrace(req, trace);
    req.headers[REQUEST_ID_HEADER] = trace.requestId;
    req.headers[HOP_ID_HEADER] = trace.hopId;
    res.setHeader(REQUEST_ID_HEADER, trace.requestId);
    const traceId = currentTraceId();
    if (traceId) {
      traceIds.set(req, traceId);
    }
    setActiveSpanAttributes({
      "spica.request_id": trace.requestId,
      "spica.hop_id": trace.hopId
    });
    runWithTrace(trace, () => (accessLog ? accessLog(req, res, next) : next()));
  };

  return {handler, getTrace: getHopTrace};
}
