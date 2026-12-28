import {EventEmitter} from "events";
import {NEVER} from "rxjs";
import {getConnectionHandlers} from "@spica-server/realtime";

describe("getConnectionHandlers", () => {
  let realtime: {find: jest.Mock; doesEmitterExist: jest.Mock; removeEmitter: jest.Mock};
  let guardService: {checkAuthentication: jest.Mock; checkAuthorization: jest.Mock};
  let getFindOptions: jest.Mock;

  beforeEach(() => {
    realtime = {
      find: jest.fn(() => NEVER),
      doesEmitterExist: jest.fn(() => true),
      removeEmitter: jest.fn()
    };
    guardService = {
      checkAuthentication: jest.fn(() => Promise.resolve(true)),
      checkAuthorization: jest.fn(() => Promise.resolve(true))
    };
    getFindOptions = jest.fn(() => Promise.resolve({limit: 1}));
  });

  function createHandlers(transformFactory?: () => Promise<undefined>) {
    return getConnectionHandlers(
      guardService,
      async () => "collection",
      getFindOptions,
      error => ({message: error.message}),
      realtime as any,
      undefined,
      undefined,
      transformFactory ? [transformFactory] : undefined
    );
  }

  function createClient() {
    return Object.assign(new EventEmitter(), {
      OPEN: 1,
      CLOSING: 2,
      CLOSED: 3,
      readyState: 1,
      send: jest.fn(),
      close: jest.fn()
    });
  }

  const createRequest = () => ({headers: {}, query: new URLSearchParams()});

  it("should release the subscription of the client once", async () => {
    const handlers = createHandlers();
    const client = createClient();

    await handlers.handleConnection(client, createRequest());
    await handlers.handleDisconnect(client);
    await handlers.handleDisconnect(client);

    expect(realtime.removeEmitter.mock.calls).toEqual([["collection", {limit: 1}]]);
  });

  it("should not release anything for a rejected client", async () => {
    guardService.checkAuthentication.mockRejectedValue(new Error("Unauthorized"));
    const handlers = createHandlers();
    const client = createClient();

    await handlers.handleConnection(client, createRequest());
    await handlers.handleDisconnect(client);

    expect(client.close).toHaveBeenCalledWith(1003);
    expect(getFindOptions).not.toHaveBeenCalled();
    expect(realtime.removeEmitter).not.toHaveBeenCalled();
  });

  it("should close the client when its options are invalid", async () => {
    getFindOptions.mockRejectedValue(new Error("Invalid limit parameter"));
    const handlers = createHandlers();
    const client = createClient();

    await handlers.handleConnection(client, createRequest());
    await handlers.handleDisconnect(client);

    expect(client.send).toHaveBeenCalledWith(`{"message":"Invalid limit parameter"}`);
    expect(realtime.removeEmitter).not.toHaveBeenCalled();
  });

  it("should close the client when preparing the stream fails", async () => {
    const handlers = createHandlers(() => Promise.reject(new Error("no schema")));
    const client = createClient();

    await handlers.handleConnection(client, createRequest());

    expect(client.send).toHaveBeenCalledWith(`{"message":"no schema"}`);
    expect(client.close).toHaveBeenCalledWith(1003);
  });

  it("should not subscribe a client that left while it was being authenticated", async () => {
    const client = createClient();
    guardService.checkAuthentication.mockImplementation(async () => {
      client.readyState = client.CLOSED;
    });

    await createHandlers().handleConnection(client, createRequest());

    expect(realtime.find).not.toHaveBeenCalled();
  });

  it("should not throw when releasing the subscription fails", async () => {
    jest.spyOn(console, "error").mockImplementation(() => {});
    realtime.removeEmitter.mockImplementation(() => {
      throw new Error("gone");
    });
    const handlers = createHandlers();
    const client = createClient();

    await handlers.handleConnection(client, createRequest());

    await expect(handlers.handleDisconnect(client)).resolves.toBeUndefined();
  });
});
