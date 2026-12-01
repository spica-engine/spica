import diagnosticsChannel from "diagnostics_channel";
import {propagation} from "@opentelemetry/api";
import {
  PARENT_HOP_ID_HEADER,
  REQUEST_ID_HEADER,
  TRACEPARENT_HEADER,
  TRACESTATE_HEADER
} from "./headers.js";
import {RequestTrace, getCurrentTrace} from "./context.js";

let installed = false;

type SetHeader = (request: any, name: string, value: string) => void;
type HasHeader = (request: any, name: string) => boolean;

export function installTracePropagation() {
  if (installed) {
    return;
  }
  installed = true;

  propagateOn(
    "undici:request:create",
    (request, name, value) => request.addHeader(name, value),
    undiciHasHeader
  );
  propagateOn(
    "http.client.request.created",
    (request, name, value) => request.setHeader(name, value),
    (request, name) => request.hasHeader(name)
  );
}

function undiciHasHeader(request: any, name: string) {
  const headers = request.headers;
  if (Array.isArray(headers)) {
    for (let i = 0; i < headers.length; i += 2) {
      if (String(headers[i]).toLowerCase() == name) {
        return true;
      }
    }
    return false;
  }
  return typeof headers == "string" && new RegExp(`(^|\\r\\n)${name}:`, "i").test(headers);
}

function propagateTraceContext(
  request: any,
  trace: RequestTrace,
  setHeader: SetHeader,
  hasHeader: HasHeader
) {
  // A function with its own OpenTelemetry setup has a propagator registered and sends a richer
  // context of its own, so this one is only the fallback for functions without instrumentation.
  if (!trace.traceparent || propagation.fields().length || hasHeader(request, TRACEPARENT_HEADER)) {
    return;
  }
  setHeader(request, TRACEPARENT_HEADER, trace.traceparent);
  if (trace.tracestate) {
    setHeader(request, TRACESTATE_HEADER, trace.tracestate);
  }
}

function propagateOn(channel: string, setHeader: SetHeader, hasHeader: HasHeader) {
  diagnosticsChannel.subscribe(channel, (message: any) => {
    const trace = getCurrentTrace();
    if (!trace) {
      return;
    }
    // An error thrown inside a diagnostics_channel subscriber is rethrown as an uncaught
    // exception, which would take the whole process down over a missing correlation header.
    try {
      setHeader(message.request, REQUEST_ID_HEADER, trace.requestId);
      setHeader(message.request, PARENT_HOP_ID_HEADER, trace.hopId);
      propagateTraceContext(message.request, trace, setHeader, hasHeader);
    } catch {}
  });
}
