import axios from "axios";
import {ActionParameters} from "@caporal/core";
import {addContext} from "../../../src/commands/context/set";
import {switchContext} from "../../../src/commands/context/switch";
import {context} from "../../../src/context";
import {config} from "../../../src/config";

describe("context exit codes", () => {
  const setParams = {
    options: {name: "ci", url: "http://localhost", apikey: "key"}
  } as unknown as ActionParameters;

  let contextSet: jest.SpyInstance;
  let contextHas: jest.SpyInstance;
  let configSet: jest.SpyInstance;

  beforeEach(() => {
    process.exitCode = undefined;
    jest.spyOn(console, "error").mockImplementation(() => {});
    jest.spyOn(console, "info").mockImplementation(() => {});
    jest.spyOn(console, "log").mockImplementation(() => {});
    contextSet = jest.spyOn(context, "set").mockImplementation();
    contextHas = jest.spyOn(context, "has");
    configSet = jest.spyOn(config, "set").mockResolvedValue(undefined);
  });

  afterEach(() => {
    process.exitCode = undefined;
    jest.restoreAllMocks();
  });

  function mockRequest(get: jest.Mock) {
    jest.spyOn(axios, "create").mockReturnValue({get} as any);
  }

  describe("context set", () => {
    it("exits 0 and saves the context when the server accepts the api key", async () => {
      mockRequest(jest.fn().mockResolvedValue({}));

      await addContext(setParams);

      expect(contextSet).toHaveBeenCalled();
      expect(process.exitCode).toBeUndefined();
    });

    it.each([
      ["a server error", {response: {statusText: "Unauthorized", data: {message: "bad key"}}}],
      ["a connection error", {request: {}, code: "ECONNREFUSED", message: "refused"}],
      ["an unexpected error", new Error("boom")]
    ])("exits 1 and keeps the context unchanged on %s", async (_, error) => {
      mockRequest(jest.fn().mockRejectedValue(error));

      await addContext(setParams);

      expect(contextSet).not.toHaveBeenCalled();
      expect(process.exitCode).toBe(1);
    });
  });

  describe("context switch", () => {
    it("exits 1 and keeps the active context when the context does not exist", async () => {
      contextHas.mockReturnValue(false);

      await switchContext({args: {name: "missing"}} as unknown as ActionParameters);

      expect(configSet).not.toHaveBeenCalled();
      expect(process.exitCode).toBe(1);
    });

    it("suggests the existing `context set` command when the context does not exist", async () => {
      contextHas.mockReturnValue(false);
      const log = jest.spyOn(console, "log");

      await switchContext({args: {name: "missing"}} as unknown as ActionParameters);

      const hint = log.mock.calls.map(args => args.join(" ")).join("\n");
      expect(hint).toContain("spica context set --name=missing");
      expect(hint).not.toContain("context add");
    });

    it("exits 0 and activates the context when it exists", async () => {
      contextHas.mockReturnValue(true);

      await switchContext({args: {name: "ci"}} as unknown as ActionParameters);

      expect(configSet).toHaveBeenCalledWith({context: "ci"});
      expect(process.exitCode).toBeUndefined();
    });
  });
});
