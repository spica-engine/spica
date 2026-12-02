import {AsyncLocalStorage} from "async_hooks";
import {
  HOP_ID_HEADER,
  REQUEST_ID_HEADER,
  TRACEPARENT_HEADER,
  TRACESTATE_HEADER,
  isValidTraceId,
  isValidTraceparent,
  isValidTracestate
} from "./headers.js";

export interface RequestTrace {
  requestId: string;
  hopId: string;
  traceparent?: string;
  tracestate?: string;
}

const currentTrace = new AsyncLocalStorage<RequestTrace | undefined>();

export function runWithTrace<T>(trace: RequestTrace | undefined, fn: () => T): T {
  return currentTrace.run(trace, fn);
}

export function getCurrentTrace(): RequestTrace | undefined {
  return currentTrace.getStore();
}

export function readRequestTrace(
  headers: {key: string; value: string}[]
): RequestTrace | undefined {
  const requestId = headers.find(header => header.key == REQUEST_ID_HEADER)?.value;
  const hopId = headers.find(header => header.key == HOP_ID_HEADER)?.value;
  if (!isValidTraceId(requestId) || !isValidTraceId(hopId)) {
    return undefined;
  }
  const trace: RequestTrace = {requestId, hopId};
  const traceparent = headers.find(header => header.key == TRACEPARENT_HEADER)?.value;
  if (isValidTraceparent(traceparent)) {
    trace.traceparent = traceparent;
    const tracestate = headers.find(header => header.key == TRACESTATE_HEADER)?.value;
    if (isValidTracestate(tracestate)) {
      trace.tracestate = tracestate;
    }
  }
  return trace;
}

export function traceRequest<T>(headers: {key: string; value: string}[], fn: () => T): T {
  return runWithTrace(readRequestTrace(headers), fn);
}
