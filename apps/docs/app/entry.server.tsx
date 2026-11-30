import {PassThrough} from "node:stream";
import {createReadableStreamFromReadable} from "@react-router/node";
import {renderToPipeableStream} from "react-dom/server";
import {ServerRouter, type EntryContext} from "react-router";

export const streamTimeout = 10_000;

export default function handleRequest(
  request: Request,
  responseStatusCode: number,
  responseHeaders: Headers,
  routerContext: EntryContext
) {
  return new Promise<Response>((resolve, reject) => {
    let status = responseStatusCode;

    // Pages are only rendered at build time to produce static HTML, so always wait for the whole
    // tree instead of streaming the shell.
    const {pipe, abort} = renderToPipeableStream(
      <ServerRouter context={routerContext} url={request.url} />,
      {
        onAllReady() {
          const body = new PassThrough();
          responseHeaders.set("Content-Type", "text/html");
          resolve(
            new Response(createReadableStreamFromReadable(body), {headers: responseHeaders, status})
          );
          pipe(body);
        },
        onShellError(error) {
          reject(error);
        },
        onError(error) {
          status = 500;
          console.error(error);
        }
      }
    );

    setTimeout(abort, streamTimeout + 1000);
  });
}
