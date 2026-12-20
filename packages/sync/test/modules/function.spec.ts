import os from "os";
import path from "path";
import fs from "fs";
import yaml from "yaml";
import {functionModule, SYSTEM_KEY_FIELDS} from "@spica-server/sync";

const SHAPES = Object.entries(SYSTEM_KEY_FIELDS);

function makeTmpDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), "spica-fn-test-"));
}

function cleanup(dir: string) {
  fs.rmSync(dir, {recursive: true, force: true});
}

const mockHttp = {
  get: jest.fn(),
  post: jest.fn(),
  put: jest.fn(),
  delete: jest.fn()
} as any;

beforeEach(() => jest.clearAllMocks());

describe("functionModule.readLocal", () => {
  it("returns empty when function dir does not exist", async () => {
    const dir = makeTmpDir();
    try {
      expect(await functionModule.readLocal(dir)).toEqual([]);
    } finally {
      cleanup(dir);
    }
  });

  it("reads schema, index.mjs, and package.json", async () => {
    const dir = makeTmpDir();
    try {
      const fnDir = path.join(dir, "function", "MyFn");
      fs.mkdirSync(fnDir, {recursive: true});
      fs.writeFileSync(
        path.join(fnDir, "schema.yaml"),
        yaml.stringify({name: "MyFn", language: "javascript", triggers: {}})
      );
      fs.writeFileSync(path.join(fnDir, "index.mjs"), "export default () => {};");
      fs.writeFileSync(
        path.join(fnDir, "package.json"),
        JSON.stringify({name: "MyFn", dependencies: {lodash: "^4.0.0"}})
      );

      const result = await functionModule.readLocal(dir);
      expect(result).toHaveLength(1);
      expect(result[0].slug).toBe("MyFn");
      expect(result[0].data.index).toBe("export default () => {};");
      expect(result[0].data.dependencies).toEqual({lodash: "^4.0.0"});
    } finally {
      cleanup(dir);
    }
  });

  it("uses index.ts for typescript functions", async () => {
    const dir = makeTmpDir();
    try {
      const fnDir = path.join(dir, "function", "TsFn");
      fs.mkdirSync(fnDir, {recursive: true});
      fs.writeFileSync(
        path.join(fnDir, "schema.yaml"),
        yaml.stringify({name: "TsFn", language: "typescript"})
      );
      fs.writeFileSync(path.join(fnDir, "index.ts"), "const x: number = 1;");

      const result = await functionModule.readLocal(dir);
      expect(result[0].data.index).toBe("const x: number = 1;");
    } finally {
      cleanup(dir);
    }
  });

  it("treats missing package.json as empty dependencies", async () => {
    const dir = makeTmpDir();
    try {
      const fnDir = path.join(dir, "function", "NoDeps");
      fs.mkdirSync(fnDir, {recursive: true});
      fs.writeFileSync(
        path.join(fnDir, "schema.yaml"),
        yaml.stringify({name: "NoDeps", language: "javascript"})
      );
      fs.writeFileSync(path.join(fnDir, "index.mjs"), "");

      const result = await functionModule.readLocal(dir);
      expect(result[0].data.dependencies).toEqual({});
    } finally {
      cleanup(dir);
    }
  });
});

describe.each(SHAPES)("functionModule.readRemote (%s records)", (_shape, key) => {
  it("fetches schema, index, and dependencies for each function", async () => {
    mockHttp.get.mockImplementation((url: string) => {
      if (url === "function")
        return Promise.resolve([{[key]: "fn1", name: "MyFn", language: "javascript"}]);
      if (url === "function/fn1/index") return Promise.resolve({index: "export default () => {};"});
      if (url === "function/fn1/dependencies")
        return Promise.resolve([{name: "lodash", version: "^4.0.0"}]);
      return Promise.resolve([]);
    });

    const result = await functionModule.readRemote(mockHttp);
    expect(result).toHaveLength(1);
    expect(result[0].slug).toBe("MyFn");
    expect(result[0].data.index).toBe("export default () => {};");
    expect(result[0].data.dependencies).toEqual({lodash: "^4.0.0"});
  });

  it("normalizes resolved env_vars and secrets objects to plain ID strings", async () => {
    mockHttp.get.mockImplementation((url: string) => {
      if (url === "function")
        return Promise.resolve([
          {
            [key]: "fn1",
            name: "MyFn",
            language: "javascript",
            env_vars: [{[key]: "ev-id-1", key: "API_KEY", value: "secret"}],
            secrets: [{[key]: "sec-id-1", key: "DB_PASS"}]
          }
        ]);
      if (url === "function/fn1/index") return Promise.resolve({index: ""});
      if (url === "function/fn1/dependencies") return Promise.resolve([]);
      return Promise.resolve([]);
    });

    const result = await functionModule.readRemote(mockHttp);
    expect(result[0].data.schema.env_vars).toEqual(["ev-id-1"]);
    expect(result[0].data.schema.secrets).toEqual(["sec-id-1"]);
  });

  it("sorts env_vars and secrets so the order the API returns them in does not matter", async () => {
    mockHttp.get.mockImplementation((url: string) => {
      if (url === "function")
        return Promise.resolve([
          {
            [key]: "fn1",
            name: "MyFn",
            env_vars: ["ev-c", {[key]: "ev-a"}, "ev-b"],
            secrets: ["sec-b", "sec-a"]
          }
        ]);
      if (url === "function/fn1/index") return Promise.resolve({index: ""});
      return Promise.resolve([]);
    });

    const result = await functionModule.readRemote(mockHttp);
    expect(result[0].data.schema.env_vars).toEqual(["ev-a", "ev-b", "ev-c"]);
    expect(result[0].data.schema.secrets).toEqual(["sec-a", "sec-b"]);
  });

  it("unwraps a paginated {data: [...]} response from the function endpoint", async () => {
    mockHttp.get.mockImplementation((url: string) => {
      if (url === "function")
        return Promise.resolve({data: [{[key]: "fn1", name: "MyFn", language: "javascript"}]});
      if (url === "function/fn1/index") return Promise.resolve({index: ""});
      if (url === "function/fn1/dependencies") return Promise.resolve([]);
      return Promise.resolve([]);
    });

    const result = await functionModule.readRemote(mockHttp);
    expect(result).toHaveLength(1);
    expect(result[0].slug).toBe("MyFn");
  });

  // Regression: a context URL pointing at the panel returns an HTML SPA page with
  // HTTP 200. Previously `fns.map` crashed cryptically; now we fail with a hint
  // instead of silently treating it as an empty remote.
  it("throws a helpful error when the endpoint returns a non-list body (e.g. panel HTML)", async () => {
    mockHttp.get.mockImplementation((url: string) => {
      if (url === "function")
        return Promise.resolve("<!doctype html><html><body>Panel</body></html>");
      return Promise.resolve([]);
    });

    await expect(functionModule.readRemote(mockHttp)).rejects.toThrow(/context URL/);
  });

  // Regression: a throttled/dropped detail request used to be swallowed into an
  // empty index, so `plan` reported changes for functions nobody had touched.
  it("fails naming the function when a detail request fails for any reason but 404", async () => {
    mockHttp.get.mockImplementation((url: string) => {
      if (url === "function") return Promise.resolve([{[key]: "fn1", name: "MyFn"}]);
      if (url === "function/fn1/index")
        return Promise.reject(Object.assign(new Error("Too Many Requests"), {status: 429}));
      return Promise.resolve([]);
    });

    await expect(functionModule.readRemote(mockHttp)).rejects.toThrow(
      /Could not read function "MyFn".*Too Many Requests/
    );
  });

  it("treats a 404 as a function that has no index or dependencies yet", async () => {
    mockHttp.get.mockImplementation((url: string) => {
      if (url === "function") return Promise.resolve([{[key]: "fn1", name: "MyFn"}]);
      return Promise.reject(Object.assign(new Error("Index does not exist."), {status: 404}));
    });

    const result = await functionModule.readRemote(mockHttp);
    expect(result[0].data.index).toBe("");
    expect(result[0].data.dependencies).toEqual({});
  });
});

describe.each(SHAPES)("functionModule.create (%s records)", (_shape, key) => {
  it("POSTs schema without env_vars, then dependencies, then index", async () => {
    mockHttp.post.mockImplementation((url: string) => {
      if (url === "function") return Promise.resolve({[key]: "new-id"});
      return Promise.resolve({});
    });
    mockHttp.put.mockResolvedValue({});

    await functionModule.create(mockHttp, {
      slug: "MyFn",
      data: {
        schema: {name: "MyFn", language: "javascript"},
        index: "export default () => {};",
        dependencies: {lodash: "4.17.21"}
      }
    });

    const schemaCall = mockHttp.post.mock.calls[0];
    expect(schemaCall[0]).toBe("function");
    expect(schemaCall[1]).not.toHaveProperty("env_vars");
    expect(mockHttp.post).toHaveBeenCalledWith("function/new-id/index", {
      index: "export default () => {};"
    });
    expect(mockHttp.post).toHaveBeenCalledWith("function/new-id/dependencies", {
      name: ["lodash@4.17.21"]
    });
    expect(mockHttp.post.mock.calls.map(([url]) => url)).toEqual([
      "function",
      "function/new-id/dependencies",
      "function/new-id/index"
    ]);
  });

  it("injects env_vars via PUT after create", async () => {
    mockHttp.post.mockImplementation((url: string) => {
      if (url === "function") return Promise.resolve({[key]: "new-id"});
      return Promise.resolve({});
    });
    mockHttp.put.mockResolvedValue({});

    await functionModule.create(mockHttp, {
      slug: "MyFn",
      data: {
        schema: {name: "MyFn", language: "javascript", env_vars: ["ev-1", "ev-2"]},
        index: "",
        dependencies: {}
      }
    });

    expect(mockHttp.put).toHaveBeenCalledWith("function/new-id/env-var/ev-1", {});
    expect(mockHttp.put).toHaveBeenCalledWith("function/new-id/env-var/ev-2", {});
  });

  it("injects secrets via PUT after create", async () => {
    mockHttp.post.mockImplementation((url: string) => {
      if (url === "function") return Promise.resolve({[key]: "new-id"});
      return Promise.resolve({});
    });
    mockHttp.put.mockResolvedValue({});

    await functionModule.create(mockHttp, {
      slug: "MyFn",
      data: {
        schema: {name: "MyFn", language: "javascript", secrets: ["sec-1", "sec-2"]},
        index: "",
        dependencies: {}
      }
    });

    expect(mockHttp.put).toHaveBeenCalledWith("function/new-id/secret/sec-1", {});
    expect(mockHttp.put).toHaveBeenCalledWith("function/new-id/secret/sec-2", {});
  });

  it("preserves version range (^) when posting dependencies", async () => {
    mockHttp.post.mockImplementation((url: string) => {
      if (url === "function") return Promise.resolve({[key]: "new-id"});
      return Promise.resolve({});
    });
    mockHttp.put.mockResolvedValue({});

    await functionModule.create(mockHttp, {
      slug: "MyFn",
      data: {
        schema: {name: "MyFn", language: "javascript"},
        index: "",
        dependencies: {lodash: "^4.17.21"}
      }
    });

    expect(mockHttp.post).toHaveBeenCalledWith("function/new-id/dependencies", {
      name: ["lodash@^4.17.21"]
    });
  });

  it("sends file: dependencies to the server as-is", async () => {
    mockHttp.post.mockImplementation((url: string) => {
      if (url === "function") return Promise.resolve({[key]: "new-id"});
      return Promise.resolve({});
    });
    mockHttp.put.mockResolvedValue({});

    await functionModule.create(mockHttp, {
      slug: "MyFn",
      data: {
        schema: {name: "MyFn", language: "javascript"},
        index: "",
        dependencies: {"local-lib": "file:../local-lib", axios: "^1.0.0"}
      }
    });

    expect(mockHttp.post).toHaveBeenCalledWith("function/new-id/dependencies", {
      name: expect.arrayContaining(["local-lib@file:../local-lib", "axios@^1.0.0"])
    });
  });

  it("skips dependencies POST when there are no dependencies", async () => {
    mockHttp.post.mockImplementation((url: string) => {
      if (url === "function") return Promise.resolve({[key]: "new-id"});
      return Promise.resolve({});
    });
    mockHttp.put.mockResolvedValue({});

    await functionModule.create(mockHttp, {
      slug: "NoDeps",
      data: {
        schema: {name: "NoDeps", language: "javascript"},
        index: "",
        dependencies: {}
      }
    });

    expect(mockHttp.post).toHaveBeenCalledTimes(2); // schema + index only
  });
});

describe.each(SHAPES)("functionModule.update (%s records)", (_shape, key) => {
  it("PUTs schema without env_vars and POSTs index", async () => {
    mockHttp.put.mockResolvedValue({});
    mockHttp.post.mockResolvedValue({});
    mockHttp.get.mockImplementation((url: string) => {
      if (url === "function/fn-id")
        return Promise.resolve({[key]: "fn-id", name: "MyFn", env_vars: []});
      return Promise.resolve([]);
    });

    await functionModule.update(
      mockHttp,
      {
        slug: "MyFn",
        data: {
          schema: {name: "MyFn"},
          index: "updated code",
          dependencies: {}
        }
      },
      "fn-id"
    );

    const putSchemaCall = mockHttp.put.mock.calls.find((c: any[]) => c[0] === "function/fn-id");
    expect(putSchemaCall).toBeDefined();
    expect(putSchemaCall[1]).not.toHaveProperty("env_vars");
    expect(putSchemaCall[1]).not.toHaveProperty("secrets");
    expect(mockHttp.post).toHaveBeenCalledWith("function/fn-id/index", {index: "updated code"});
  });

  it("injects newly added env_vars and ejects removed ones", async () => {
    mockHttp.put.mockResolvedValue({});
    mockHttp.post.mockResolvedValue({});
    mockHttp.delete.mockResolvedValue({});
    mockHttp.get.mockImplementation((url: string) => {
      if (url === "function/fn-id")
        return Promise.resolve({[key]: "fn-id", name: "MyFn", env_vars: ["ev-old", "ev-keep"]});
      return Promise.resolve([]); // dependencies
    });

    await functionModule.update(
      mockHttp,
      {
        slug: "MyFn",
        data: {
          schema: {name: "MyFn", env_vars: ["ev-keep", "ev-new"]},
          index: "",
          dependencies: {}
        }
      },
      "fn-id"
    );

    expect(mockHttp.put).toHaveBeenCalledWith("function/fn-id/env-var/ev-new", {});
    expect(mockHttp.delete).toHaveBeenCalledWith("function/fn-id/env-var/ev-old");
    expect(mockHttp.put).not.toHaveBeenCalledWith("function/fn-id/env-var/ev-keep", {});
  });

  it("injects newly added secrets and ejects removed ones", async () => {
    mockHttp.put.mockResolvedValue({});
    mockHttp.post.mockResolvedValue({});
    mockHttp.delete.mockResolvedValue({});
    mockHttp.get.mockImplementation((url: string) => {
      if (url === "function/fn-id")
        return Promise.resolve({
          [key]: "fn-id",
          name: "MyFn",
          env_vars: [],
          secrets: ["sec-old", "sec-keep"]
        });
      return Promise.resolve([]); // dependencies
    });

    await functionModule.update(
      mockHttp,
      {
        slug: "MyFn",
        data: {
          schema: {name: "MyFn", secrets: ["sec-keep", "sec-new"]},
          index: "",
          dependencies: {}
        }
      },
      "fn-id"
    );

    expect(mockHttp.put).toHaveBeenCalledWith("function/fn-id/secret/sec-new", {});
    expect(mockHttp.delete).toHaveBeenCalledWith("function/fn-id/secret/sec-old");
    expect(mockHttp.put).not.toHaveBeenCalledWith("function/fn-id/secret/sec-keep", {});
  });

  it("installs dependencies before uploading the index during update", async () => {
    mockHttp.put.mockResolvedValue({});
    mockHttp.post.mockResolvedValue({});
    mockHttp.delete.mockResolvedValue({});
    mockHttp.get.mockImplementation((url: string) => {
      if (url === "function/fn-id")
        return Promise.resolve({[key]: "fn-id", name: "MyFn", env_vars: []});
      return Promise.resolve([]);
    });

    await functionModule.update(
      mockHttp,
      {
        slug: "MyFn",
        data: {schema: {name: "MyFn"}, index: "code", dependencies: {axios: "^1.0.0"}}
      },
      "fn-id"
    );

    const posted = mockHttp.post.mock.calls.map(([url]) => url);
    expect(posted).toEqual(["function/fn-id/dependencies", "function/fn-id/index"]);
  });

  it("sends file: dependencies to the server during update", async () => {
    mockHttp.put.mockResolvedValue({});
    mockHttp.post.mockResolvedValue({});
    mockHttp.delete.mockResolvedValue({});
    mockHttp.get.mockImplementation((url: string) => {
      if (url === "function/fn-id")
        return Promise.resolve({[key]: "fn-id", name: "MyFn", env_vars: []});
      return Promise.resolve([]); // no existing deps
    });

    await functionModule.update(
      mockHttp,
      {
        slug: "MyFn",
        data: {
          schema: {name: "MyFn"},
          index: "",
          dependencies: {"local-lib": "file:../local-lib", axios: "^1.0.0"}
        }
      },
      "fn-id"
    );

    expect(mockHttp.post).toHaveBeenCalledWith("function/fn-id/dependencies", {
      name: expect.arrayContaining(["local-lib@file:../local-lib", "axios@^1.0.0"])
    });
  });

  it("deletes removed dependencies and adds new ones", async () => {
    mockHttp.put.mockResolvedValue({});
    mockHttp.post.mockResolvedValue({});
    mockHttp.delete.mockResolvedValue({});
    mockHttp.get.mockImplementation((url: string) => {
      if (url === "function/fn-id")
        return Promise.resolve({[key]: "fn-id", name: "MyFn", env_vars: []});
      return Promise.resolve([
        {name: "old-pkg", version: "^1.0.0"},
        {name: "keep-pkg", version: "^2.0.0"}
      ]);
    });

    await functionModule.update(
      mockHttp,
      {
        slug: "MyFn",
        data: {
          schema: {name: "MyFn"},
          index: "",
          dependencies: {"keep-pkg": "^2.0.0", "new-pkg": "^3.0.0"}
        }
      },
      "fn-id"
    );

    expect(mockHttp.delete).toHaveBeenCalledWith("function/fn-id/dependencies/old-pkg");
    expect(mockHttp.post).toHaveBeenCalledWith("function/fn-id/dependencies", {
      name: ["new-pkg@^3.0.0"]
    });
  });
});

describe.each(SHAPES)("functionModule.writeLocal (%s records)", (_shape, key) => {
  it("creates schema.yaml, index.mjs, and package.json", async () => {
    const dir = makeTmpDir();
    try {
      await functionModule.writeLocal(dir, {
        slug: "MyFn",
        id: "fn1",
        data: {
          schema: {[key]: "fn1", name: "MyFn", language: "javascript"},
          index: "export default () => {};",
          dependencies: {}
        }
      });

      const fnDir = path.join(dir, "function", "MyFn");
      expect(fs.existsSync(path.join(fnDir, "schema.yaml"))).toBe(true);
      expect(fs.existsSync(path.join(fnDir, "index.mjs"))).toBe(true);
      expect(fs.existsSync(path.join(fnDir, "package.json"))).toBe(true);

      const index = fs.readFileSync(path.join(fnDir, "index.mjs"), "utf-8");
      expect(index).toBe("export default () => {};");
    } finally {
      cleanup(dir);
    }
  });
});

describe("functionModule.diffFields", () => {
  it("returns 'schema' when schema differs", () => {
    const changed = functionModule.diffFields(
      {schema: {name: "f", timeout: 30}, index: "", dependencies: {}},
      {schema: {name: "f", timeout: 60}, index: "", dependencies: {}}
    );
    expect(changed).toContain("schema");
  });

  it("returns 'index' when code differs", () => {
    const changed = functionModule.diffFields(
      {schema: {name: "f"}, index: "new code", dependencies: {}},
      {schema: {name: "f"}, index: "old code", dependencies: {}}
    );
    expect(changed).toContain("index");
  });

  it("returns 'dependencies' when deps differ", () => {
    const changed = functionModule.diffFields(
      {schema: {name: "f"}, index: "", dependencies: {lodash: "^4.0.0"}},
      {schema: {name: "f"}, index: "", dependencies: {}}
    );
    expect(changed).toContain("dependencies");
  });

  it("returns 'env_vars' when env_vars differ", () => {
    const changed = functionModule.diffFields(
      {schema: {name: "f", env_vars: ["ev-1", "ev-2"]}, index: "", dependencies: {}},
      {schema: {name: "f", env_vars: ["ev-1"]}, index: "", dependencies: {}}
    );
    expect(changed).toContain("env_vars");
  });

  it("does not flag env_vars change as schema change", () => {
    const changed = functionModule.diffFields(
      {schema: {name: "f", env_vars: ["ev-1"]}, index: "", dependencies: {}},
      {schema: {name: "f", env_vars: ["ev-2"]}, index: "", dependencies: {}}
    );
    expect(changed).not.toContain("schema");
    expect(changed).toContain("env_vars");
  });

  it("returns 'secrets' when secrets differ", () => {
    const changed = functionModule.diffFields(
      {schema: {name: "f", secrets: ["sec-1", "sec-2"]}, index: "", dependencies: {}},
      {schema: {name: "f", secrets: ["sec-1"]}, index: "", dependencies: {}}
    );
    expect(changed).toContain("secrets");
  });

  it("does not flag secrets change as schema change", () => {
    const changed = functionModule.diffFields(
      {schema: {name: "f", secrets: ["sec-1"]}, index: "", dependencies: {}},
      {schema: {name: "f", secrets: ["sec-2"]}, index: "", dependencies: {}}
    );
    expect(changed).not.toContain("schema");
    expect(changed).toContain("secrets");
  });

  it("returns empty when everything matches", () => {
    const data = {schema: {name: "f"}, index: "x", dependencies: {lodash: "^4"}};
    const changed = functionModule.diffFields(data, data);
    expect(changed).toEqual([]);
  });
});

describe("functionModule.renderDetail", () => {
  it("includes a dependencies diff when local has a file: dep the remote lacks", () => {
    // Server stores and returns file: deps too, so a mismatch is a real diff.
    const local = {
      slug: "f",
      data: {
        schema: {name: "f"},
        index: "",
        dependencies: {
          "@spica-devkit/bucket": "^0.18.25",
          axios: "^0.21.4",
          "@spica-fn/Common": "file:../Common"
        }
      }
    };
    const remote = {
      slug: "f",
      id: "id1",
      data: {
        schema: {name: "f"},
        index: "",
        dependencies: {
          "@spica-devkit/bucket": "^0.18.25",
          axios: "^0.21.4"
        }
      }
    };
    const detail = functionModule.renderDetail(local, remote);
    expect(detail).toHaveProperty("dependencies");
  });

  it("includes a dependencies diff when deps actually differ", () => {
    const local = {
      slug: "f",
      data: {schema: {name: "f"}, index: "", dependencies: {axios: "^0.21.4", lodash: "^4.0.0"}}
    };
    const remote = {
      slug: "f",
      id: "id1",
      data: {schema: {name: "f"}, index: "", dependencies: {axios: "^0.21.4"}}
    };
    const detail = functionModule.renderDetail(local, remote);
    expect(detail).toHaveProperty("dependencies");
  });
});

describe("functionModule.renderDetail key order", () => {
  const resource = (schema: Record<string, unknown>) => ({
    slug: "f",
    id: "id1",
    data: {schema, index: "", dependencies: {}}
  });

  it("does not show a schema diff when only the key order differs", () => {
    const local = resource({name: "f", warmWorkers: 1, concurrencyPerWorker: 20});
    const remote = resource({name: "f", concurrencyPerWorker: 20, warmWorkers: 1});

    expect(functionModule.renderDetail(local, remote)).not.toHaveProperty("schema");
  });

  it("shows only the really changed key when key order also differs", () => {
    const local = resource({name: "f", timeout: 60, warmWorkers: 1, concurrencyPerWorker: 20});
    const remote = resource({
      name: "f",
      timeout: 30,
      concurrencyPerWorker: 20,
      warmWorkers: 1
    });

    const changedLines = functionModule
      .renderDetail(local, remote)
      .schema.split("\n")
      .filter(line => /^[+-]/.test(line) && !/^(\+\+\+|---)/.test(line));

    expect(changedLines).toEqual(["-timeout: 30", "+timeout: 60"]);
  });

  it("sorts keys of nested objects as well", () => {
    const local = resource({name: "f", triggers: {h: {type: "http", active: true}}});
    const remote = resource({name: "f", triggers: {h: {active: true, type: "http"}}});

    expect(functionModule.renderDetail(local, remote)).not.toHaveProperty("schema");
  });
});

describe("functionModule order field", () => {
  const fn = (schema: Record<string, unknown>) => ({schema, index: "", dependencies: {}});
  const resource = (schema: Record<string, unknown>) => ({slug: "f", id: "1", data: fn(schema)});

  it("does not report a function whose only difference is order", () => {
    expect(functionModule.diffFields(fn({name: "f", order: 39}), fn({name: "f"}))).toEqual([]);
    expect(functionModule.diffFields(fn({name: "f", order: 1}), fn({name: "f", order: 2}))).toEqual(
      []
    );
  });

  it("still reports the other fields of a function whose order differs", () => {
    expect(
      functionModule.diffFields(
        fn({name: "f", order: 1, timeout: 60}),
        fn({name: "f", order: 2, timeout: 30})
      )
    ).toEqual(["schema"]);
  });

  it("does not show order in the schema detail", () => {
    const detail = functionModule.renderDetail(
      resource({name: "f", timeout: 60}),
      resource({name: "f", timeout: 30, order: 39})
    );
    expect(detail.schema).not.toContain("order");
  });
});

describe("functionModule.diffFields trigger array order", () => {
  const withAuthenticate = (authenticate: string[]) => ({
    schema: {name: "f", triggers: {h: {type: "http", active: true, options: {authenticate}}}},
    index: "",
    dependencies: {}
  });

  it("ignores a reorder of the http authenticate strategies", () => {
    const changed = functionModule.diffFields(
      withAuthenticate(["IDENTITY", "APIKEY"]),
      withAuthenticate(["APIKEY", "IDENTITY"])
    );
    expect(changed).toEqual([]);
  });

  it("still reports different authenticate strategies", () => {
    const changed = functionModule.diffFields(
      withAuthenticate(["IDENTITY"]),
      withAuthenticate(["IDENTITY", "APIKEY"])
    );
    expect(changed).toEqual(["schema"]);
  });

  it("shows no schema detail when only the authenticate order differs", () => {
    const toResource = (data: ReturnType<typeof withAuthenticate>) => ({slug: "f", id: "1", data});
    const detail = functionModule.renderDetail(
      toResource(withAuthenticate(["IDENTITY", "APIKEY"])),
      toResource(withAuthenticate(["APIKEY", "IDENTITY"]))
    );
    expect(detail).not.toHaveProperty("schema");
  });
});

describe("function dependency versions reported by the instance", () => {
  const fn = (dependencies: Record<string, string>) => ({
    schema: {name: "f"},
    index: "",
    dependencies
  });
  const changed = (local: Record<string, string>, remote: Record<string, string>) =>
    functionModule.diffFields(fn(local), fn(remote)).includes("dependencies");

  it("treats the caret npm records for an exact version as unchanged", () => {
    expect(changed({axios: "1.16.0"}, {axios: "^1.16.0"})).toBe(false);
  });

  it("treats a newer install that still satisfies the range as unchanged", () => {
    expect(changed({dayjs: "^1.11.13"}, {dayjs: "^1.11.23"})).toBe(false);
  });

  it("reports a change when the installed version no longer satisfies the files", () => {
    expect(changed({dayjs: "^1.12.0"}, {dayjs: "^1.11.23"})).toBe(true);
    expect(changed({axios: "1.16.1"}, {axios: "^1.16.0"})).toBe(true);
  });

  it("reports added and removed dependencies", () => {
    expect(changed({axios: "1.16.0", uuid: "11.1.0"}, {axios: "^1.16.0"})).toBe(true);
    expect(changed({axios: "1.16.0"}, {axios: "^1.16.0", uuid: "^11.1.0"})).toBe(true);
  });

  it("reinstalls when a tilde spec on the instance is raised to get a newer patch", () => {
    expect(changed({axios: "~1.16.5"}, {axios: "~1.16.0"})).toBe(true);
    expect(changed({axios: "1.16.5"}, {axios: "~1.16.0"})).toBe(true);
  });

  it("reinstalls when a tilde spec on the instance is replaced by another kind of spec", () => {
    // npm records ~1.16.0 as written, so the instance may run 1.16.9; a pin must reinstall.
    expect(changed({axios: "1.16.0"}, {axios: "~1.16.0"})).toBe(true);
    expect(changed({axios: "^1.16.0"}, {axios: "~1.16.0"})).toBe(true);
  });

  it("treats specs npm records as written as unchanged only when the text matches", () => {
    expect(changed({axios: "~1.16.0"}, {axios: "~1.16.0"})).toBe(false);
    expect(changed({axios: "1.16.x"}, {axios: "1.16.x"})).toBe(false);
    expect(changed({axios: ">=1.16.2 <1.17.0"}, {axios: ">=1.16.2 <1.17.0"})).toBe(false);
    expect(changed({axios: "~1.16.0"}, {axios: "~1.16.3"})).toBe(true);
  });

  it("downgrades with a pinned or tilde spec and settles after the reinstall", () => {
    // npm recorded ^1.20.0 after installing 1.20.0; the files now ask for an older version.
    expect(changed({axios: "1.16.5"}, {axios: "^1.20.0"})).toBe(true);
    expect(changed({axios: "1.16.5"}, {axios: "^1.16.5"})).toBe(false);

    expect(changed({axios: "~1.16.5"}, {axios: "^1.20.0"})).toBe(true);
    expect(changed({axios: "~1.16.5"}, {axios: "~1.16.5"})).toBe(false);

    // A caret range the installed version still satisfies cannot downgrade.
    expect(changed({axios: "^1.16.0"}, {axios: "^1.20.0"})).toBe(false);
  });

  it("is stable after reinstalling the raised spec", () => {
    expect(changed({axios: "1.16.5"}, {axios: "^1.16.5"})).toBe(false);
    expect(changed({axios: "~1.16.5"}, {axios: "~1.16.5"})).toBe(false);
  });

  it("reinstalls once when an exact or caret install is changed to a tilde spec", () => {
    // npm then records ~1.16.0 as written, so the next plan matches by text.
    expect(changed({axios: "~1.16.0"}, {axios: "^1.16.2"})).toBe(true);
  });

  it("compares non-semver specs as text", () => {
    expect(changed({api: "file:../Api"}, {api: "file:../Api"})).toBe(false);
    expect(changed({api: "file:../Api"}, {api: "file:../Other"})).toBe(true);
    expect(changed({lib: "latest"}, {lib: "^2.0.0"})).toBe(true);
  });

  it("renders no dependency diff when the versions are satisfied", () => {
    const detail = functionModule.renderDetail(
      {slug: "f", data: fn({axios: "1.16.0"})},
      {slug: "f", id: "1", data: fn({axios: "^1.16.0"})}
    );
    expect(detail.dependencies).toBeUndefined();
  });

  it("reinstalls a dependency whose tilde spec was raised", async () => {
    const http = {
      get: jest.fn().mockResolvedValue([{name: "axios", version: "~1.16.0"}]),
      post: jest.fn().mockResolvedValue({}),
      delete: jest.fn().mockResolvedValue({})
    } as any;

    await functionModule.uploadDependencies(http, "fn1", {axios: "~1.16.5"});

    expect(http.post).toHaveBeenCalledWith("function/fn1/dependencies", {
      name: ["axios@~1.16.5"]
    });
    expect(http.delete).not.toHaveBeenCalled();
  });

  it("installs only the dependencies the instance does not satisfy", async () => {
    const http = {
      get: jest.fn().mockResolvedValue([
        {name: "axios", version: "^1.16.0"},
        {name: "dayjs", version: "^1.11.23"},
        {name: "old", version: "^1.0.0"}
      ]),
      post: jest.fn().mockResolvedValue({}),
      delete: jest.fn().mockResolvedValue({})
    } as any;

    await functionModule.uploadDependencies(http, "fn1", {
      axios: "1.16.0",
      dayjs: "^1.12.0",
      uuid: "11.1.0"
    });

    expect(http.post).toHaveBeenCalledWith("function/fn1/dependencies", {
      name: ["dayjs@^1.12.0", "uuid@11.1.0"]
    });
    expect(http.delete).toHaveBeenCalledWith("function/fn1/dependencies/old");
  });
});

describe("functionModule.dependenciesOf", () => {
  it("lists the functions imported as @spica-fn packages", () => {
    const local = {
      slug: "api",
      data: {
        schema: {name: "api"},
        index: "",
        dependencies: {"@spica-fn/notifications": "file:../notifications", axios: "^1.0.0"}
      }
    };

    expect(functionModule.dependenciesOf!(local)).toEqual(["notifications"]);
  });
});

describe("functionModule.create", () => {
  const local = {
    slug: "fn",
    data: {
      schema: {name: "fn", language: "typescript"},
      index: "let a: number = 'x'",
      dependencies: {}
    }
  };

  it("resumes from the created function when a retry follows a failed index upload", async () => {
    const http = {
      get: jest.fn().mockResolvedValue([]),
      put: jest.fn(),
      post: jest.fn(async (url: string) => {
        if (url == "function") return {_id: "fn-id", name: "fn"};
        if (http.post.mock.calls.filter(([u]) => u.endsWith("/index")).length == 1) {
          throw Object.assign(new Error("boom"), {status: 500});
        }
      })
    } as any;

    await expect(functionModule.create(http, local)).rejects.toThrow("boom");
    await functionModule.create(http, local);

    const created = http.post.mock.calls.filter(([url]: [string]) => url == "function");
    expect(created).toHaveLength(1);
  });

  it("reports the diagnostics of a rejected build with their position", async () => {
    const diagnostics = [
      {
        code: 2322,
        text: "Type 'string' is not assignable to type 'number'.",
        start: {line: 1, column: 5}
      }
    ];
    const http = {
      get: jest.fn().mockResolvedValue([]),
      put: jest.fn(),
      post: jest.fn(async (url: string) => {
        if (url == "function") return {_id: "fn-id", name: "fn"};
        throw Object.assign(new Error(JSON.stringify(diagnostics)), {status: 422});
      })
    } as any;

    const error = await functionModule.create(http, local).catch(e => e);

    expect(error.message).toBe(
      "The build was rejected:\nindex.ts(1,5): TS2322: Type 'string' is not assignable to type 'number'."
    );
  });

  it("keeps the original error when a 422 carries no diagnostics", async () => {
    const http = {
      get: jest.fn().mockResolvedValue([]),
      post: jest.fn(async (url: string) => {
        if (url == "function") return {_id: "fn-id", name: "fn"};
        throw Object.assign(new Error("invalid"), {status: 422});
      })
    } as any;

    const error = await functionModule.create(http, local).catch(e => e);

    expect(error.message).toBe("invalid");
  });
});
