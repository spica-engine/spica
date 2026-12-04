interface PaginatedResponse {
  meta: {total: number};
  data: unknown[];
}

function isPaginatedResponse(value: unknown): value is PaginatedResponse {
  return (
    typeof value === "object" &&
    value !== null &&
    "meta" in value &&
    Array.isArray((value as any).data)
  );
}

// With paginate=true the API answers {meta, data} instead of a bare array.
export function listStructuredContent(key: string, response: unknown): Record<string, unknown> {
  if (isPaginatedResponse(response)) {
    return {[key]: response.data, meta: response.meta};
  }
  return {[key]: response};
}
