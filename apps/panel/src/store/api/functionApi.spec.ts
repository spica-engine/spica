import {afterEach, beforeAll, describe, expect, it, jest} from "@jest/globals";
import {configureStore} from "@reduxjs/toolkit";
import {createApi, fetchBaseQuery} from "@reduxjs/toolkit/query/react";
import {errorToastMiddleware, setErrorNotifier} from "../errorToast";

const baseApi = createApi({
  reducerPath: "api",
  baseQuery: fetchBaseQuery({baseUrl: "http://spica.test"}),
  tagTypes: ["Function"],
  endpoints: () => ({})
});

jest.unstable_mockModule("./baseApi", () => ({baseApi, default: baseApi}));

describe("clearFunctionLogs", () => {
  const originalFetch = globalThis.fetch;
  let functionApi: (typeof import("./functionApi"))["functionApi"];

  beforeAll(async () => {
    ({functionApi} = await import("./functionApi"));
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    setErrorNotifier(null);
  });

  const clear = async (status: number, message?: string) => {
    const fetchMock = jest.fn(
      async (_request: Request) =>
        new Response(message ? JSON.stringify({statusCode: status, message}) : null, {
          status,
          headers: {"content-type": "application/json"}
        })
    );
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    const notifier = jest.fn();
    setErrorNotifier(notifier);

    const store = configureStore({
      reducer: {[baseApi.reducerPath]: baseApi.reducer},
      middleware: getDefault => getDefault().concat(baseApi.middleware, errorToastMiddleware)
    });
    const result = await store.dispatch(
      functionApi.endpoints.clearFunctionLogs.initiate({
        functionId: "fn1",
        begin: "2026-12-24T00:00:00.000Z",
        end: "2026-12-24T23:59:59.999Z"
      })
    );
    return {result, notifier, request: fetchMock.mock.calls[0][0]};
  };

  it("deletes the function's logs within the range", async () => {
    const {result, notifier, request} = await clear(204);
    const url = new URL(request.url);
    expect(request.method).toBe("DELETE");
    expect(url.pathname).toBe("/function-logs/fn1");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      begin: "2026-12-24T00:00:00.000Z",
      end: "2026-12-24T23:59:59.999Z"
    });
    expect(result.error).toBeUndefined();
    expect(notifier).not.toHaveBeenCalled();
  });

  it("does not report a function without logs as a failure", async () => {
    const {result, notifier} = await clear(404, "Log for function with ID fn1 not found");
    expect(result.error).toBeUndefined();
    expect(notifier).not.toHaveBeenCalled();
  });

  it.each([403, 500])("reports a %i", async status => {
    const {result, notifier} = await clear(status, "nope");
    expect(result.error).toMatchObject({status});
    expect(notifier).toHaveBeenCalledWith("nope");
  });
});
