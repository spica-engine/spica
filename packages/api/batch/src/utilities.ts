import {BatchOptions, HTTPResponse, Request, Response} from "@spica-server/interface-batch";

export function handleResponse(request: Request, response: HTTPResponse): Response {
  return {
    id: request.id,
    status: response.status,
    headers: response.headers,
    body: response.body
  };
}

export function splitIntoChunks<T>(items: T[], limit: number) {
  let chunks: T[][] = [];
  if (limit > 0) {
    while (items.length) {
      chunks.push(items.splice(0, limit));
    }
  } else {
    chunks = [items];
  }

  return chunks;
}

export function getBaseUrl(req, options: BatchOptions) {
  // `req.protocol` follows X-Forwarded-Proto, which would let a caller choose the target host.
  const protocol = req.socket.encrypted ? "https" : "http";
  return `${protocol}://localhost:${options.port}`;
}

export const BATCH_HEADER = "x-spica-batch";

const CLIENT_ORIGIN_HEADERS = /^(x-forwarded-.*|x-real-ip|forwarded)$/i;

// Sub-requests skip the reverse proxy, so the headers it would have overwritten can't come from the caller.
export function getSubRequestHeaders(req, headers: object = {}): Record<string, string> {
  const allowed = Object.entries(headers).filter(
    ([name]) => !CLIENT_ORIGIN_HEADERS.test(name) && name.toLowerCase() != BATCH_HEADER
  );

  return {
    ...Object.fromEntries(allowed),
    "x-forwarded-for": req.ip,
    [BATCH_HEADER]: "1"
  };
}
