export const REQUEST_ID_HEADER = "x-spica-request-id";
export const HOP_ID_HEADER = "x-spica-hop-id";
export const PARENT_HOP_ID_HEADER = "x-spica-parent-hop-id";
export const TRACEPARENT_HEADER = "traceparent";
export const TRACESTATE_HEADER = "tracestate";

const VALID_TRACE_ID = /^[A-Za-z0-9-]{8,64}$/;

export function isValidTraceId(value: unknown): value is string {
  return typeof value == "string" && VALID_TRACE_ID.test(value);
}

const VALID_TRACEPARENT = /^[0-9a-f]{2}-[0-9a-f]{32}-[0-9a-f]{16}-[0-9a-f]{2}$/;
const VALID_TRACESTATE = /^[\x20-\x7e]{1,512}$/;

export function isValidTraceparent(value: unknown): value is string {
  return typeof value == "string" && VALID_TRACEPARENT.test(value);
}

export function isValidTracestate(value: unknown): value is string {
  return typeof value == "string" && VALID_TRACESTATE.test(value);
}
