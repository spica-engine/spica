import {context, propagation, trace} from "@opentelemetry/api";

export function currentTraceContextHeaders(): {key: string; value: string}[] {
  const carrier: Record<string, string> = {};
  propagation.inject(context.active(), carrier);
  return Object.entries(carrier).map(([key, value]) => ({key, value}));
}

export function runWithTraceContext<T>(headers: {key: string; value: string}[], fn: () => T): T {
  const carrier: Record<string, string> = {};
  for (const {key, value} of headers) {
    carrier[key] = value;
  }
  return context.with(propagation.extract(context.active(), carrier), fn);
}

export function currentTraceId(): string | undefined {
  return trace.getActiveSpan()?.spanContext().traceId;
}

export function setActiveSpanAttributes(attributes: Record<string, string>) {
  trace.getActiveSpan()?.setAttributes(attributes);
}
