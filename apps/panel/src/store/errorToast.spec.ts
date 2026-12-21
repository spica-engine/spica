import {describe, it, expect, afterEach, jest} from "@jest/globals";
import {
  errorToastMiddleware,
  extractErrorMessage,
  setErrorNotifier,
  shouldNotify,
  silenceErrorsFor,
  silentErrors
} from "./errorToast";

const rejected = (arg: Record<string, unknown>, payload: unknown = {status: 400, data: {message: "bad"}}) => ({
  type: "api/executeMutation/rejected",
  payload,
  meta: {rejectedWithValue: true, requestStatus: "rejected", requestId: "1", arg}
});

describe("errorToast", () => {
  afterEach(() => setErrorNotifier(null));

  it("extracts the server message", () => {
    expect(extractErrorMessage({status: 400, data: {message: "must have required property 'title'"}})).toBe(
      "must have required property 'title'"
    );
    expect(extractErrorMessage({status: 400, data: {message: ["a", "b"]}})).toBe("a, b");
    expect(extractErrorMessage({status: "FETCH_ERROR", error: "TypeError: Failed to fetch"})).toBe(
      "TypeError: Failed to fetch"
    );
    expect(extractErrorMessage({status: 500, data: {}})).toBe("Request failed with status 500");
    expect(extractErrorMessage(undefined)).toBe("Request failed");
  });

  it("notifies only for failed mutations that did not opt out", () => {
    expect(shouldNotify(rejected({type: "mutation", endpointName: "createBucket"}))).toBe(true);
    expect(shouldNotify(rejected({type: "query", endpointName: "getBuckets"}))).toBe(false);
    expect(shouldNotify(rejected({type: "mutation", endpointName: "login"}))).toBe(false);
    expect(
      shouldNotify(rejected({type: "mutation", endpointName: "updateBucket", ...silentErrors("indexes")}))
    ).toBe(false);
    expect(
      shouldNotify(rejected({type: "mutation", endpointName: "updateBucket"}, {status: 401, data: {}}))
    ).toBe(false);
  });

  it("supports registering silent endpoints", () => {
    silenceErrorsFor("someMutation");
    expect(shouldNotify(rejected({type: "mutation", endpointName: "someMutation"}))).toBe(false);
  });

  it("passes the message to the notifier from the middleware", () => {
    const notifier = jest.fn();
    setErrorNotifier(notifier);
    const next = jest.fn(action => action);
    const action = rejected({type: "mutation", endpointName: "updateWebhook"});
    (errorToastMiddleware as any)({})(next)(action);
    expect(next).toHaveBeenCalledWith(action);
    expect(notifier).toHaveBeenCalledWith("bad");
  });
});
