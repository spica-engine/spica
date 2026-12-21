import os from "os";
import path from "path";
import fs from "fs";
import yaml from "yaml";
import {bucketModule, SYSTEM_KEY_FIELDS} from "@spica-server/sync";

const SHAPES = Object.entries(SYSTEM_KEY_FIELDS);

function makeTmpDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), "spica-bucket-test-"));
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

describe("bucketModule.readLocal", () => {
  it("returns empty array when bucket dir does not exist", async () => {
    const dir = makeTmpDir();
    try {
      const result = await bucketModule.readLocal(dir);
      expect(result).toEqual([]);
    } finally {
      cleanup(dir);
    }
  });

  it("reads schema.yaml files from bucket subfolders", async () => {
    const dir = makeTmpDir();
    try {
      const bucketDir = path.join(dir, "bucket", "Pages");
      fs.mkdirSync(bucketDir, {recursive: true});
      fs.writeFileSync(
        path.join(bucketDir, "schema.yaml"),
        yaml.stringify({title: "Pages", description: "test", properties: {name: {type: "string"}}})
      );

      const result = await bucketModule.readLocal(dir);
      expect(result).toHaveLength(1);
      expect(result[0].slug).toBe("Pages");
      expect(result[0].data.title).toBe("Pages");
    } finally {
      cleanup(dir);
    }
  });

  it("skips folders without schema.yaml", async () => {
    const dir = makeTmpDir();
    try {
      const bucketDir = path.join(dir, "bucket", "Empty");
      fs.mkdirSync(bucketDir, {recursive: true});

      const result = await bucketModule.readLocal(dir);
      expect(result).toHaveLength(0);
    } finally {
      cleanup(dir);
    }
  });
});

describe.each(SHAPES)("bucketModule.readRemote (%s records)", (_shape, key) => {
  it("maps remote buckets to slugged resources using title", async () => {
    mockHttp.get.mockResolvedValue([
      {[key]: "id1", title: "Pages", properties: {}},
      {[key]: "id2", title: "Users", properties: {}}
    ]);

    const result = await bucketModule.readRemote(mockHttp);
    expect(result).toHaveLength(2);
    expect(result[0]).toMatchObject({slug: "Pages", id: "id1"});
    expect(result[1]).toMatchObject({slug: "Users", id: "id2"});
    expect(mockHttp.get).toHaveBeenCalledWith("bucket");
  });
});

describe("bucketModule.create", () => {
  it("POSTs bucket data", async () => {
    mockHttp.post.mockResolvedValue({});
    await bucketModule.create(mockHttp, {slug: "Pages", data: {title: "Pages"} as any});
    expect(mockHttp.post).toHaveBeenCalledWith("bucket", {title: "Pages"});
  });
});

describe("bucketModule.update", () => {
  it("PUTs bucket data with remoteId", async () => {
    mockHttp.put.mockResolvedValue({});
    await bucketModule.update(mockHttp, {slug: "Pages", data: {title: "Pages"} as any}, "abc123");
    expect(mockHttp.put).toHaveBeenCalledWith("bucket/abc123", {title: "Pages"});
  });
});

describe("bucketModule.delete", () => {
  it("DELETEs bucket by remoteId", async () => {
    mockHttp.delete.mockResolvedValue({});
    await bucketModule.delete(mockHttp, "abc123");
    expect(mockHttp.delete).toHaveBeenCalledWith("bucket/abc123");
  });
});

describe("bucketModule.writeLocal", () => {
  it("creates schema.yaml under bucket/<slug>/", async () => {
    const dir = makeTmpDir();
    try {
      await bucketModule.writeLocal(dir, {
        slug: "Pages",
        id: "id1",
        data: {title: "Pages", properties: {}} as any
      });

      const filePath = path.join(dir, "bucket", "Pages", "schema.yaml");
      expect(fs.existsSync(filePath)).toBe(true);
      const content = yaml.parse(fs.readFileSync(filePath, "utf-8"));
      expect(content.title).toBe("Pages");
    } finally {
      cleanup(dir);
    }
  });
});

describe("bucketModule.deleteLocal", () => {
  it("removes bucket/<slug>/ directory", async () => {
    const dir = makeTmpDir();
    try {
      const bucketDir = path.join(dir, "bucket", "Pages");
      fs.mkdirSync(bucketDir, {recursive: true});
      fs.writeFileSync(path.join(bucketDir, "schema.yaml"), "title: Pages\n");

      await bucketModule.deleteLocal(dir, "Pages");
      expect(fs.existsSync(bucketDir)).toBe(false);
    } finally {
      cleanup(dir);
    }
  });
});

describe.each(SHAPES)("bucketModule.diffFields (%s records)", (_shape, key) => {
  it("returns changed field names excluding key", () => {
    const local = {title: "Pages", description: "old", [key]: "local"} as any;
    const remote = {title: "Pages", description: "new", [key]: "remote"} as any;
    const changed = bucketModule.diffFields(local, remote);
    expect(changed).toContain("description");
    expect(changed).not.toContain(key);
  });
});

describe("bucketModule.renderDetail key order", () => {
  const resource = (data: Record<string, unknown>) => ({slug: "pages", id: "id1", data}) as any;

  it("reports only the really changed key when the key order differs", () => {
    const local = resource({title: "Pages", description: "new", primary: "title"});
    const remote = resource({title: "Pages", primary: "title", description: "old"});

    const changedLines = bucketModule
      .renderDetail(local, remote)
      .schema.split("\n")
      .filter(line => /^[+-]/.test(line) && !/^(\+\+\+|---)/.test(line));

    expect(changedLines).toEqual(["-description: old", "+description: new"]);
  });

  it("produces no changed lines when only the key order differs", () => {
    const local = resource({title: "Pages", properties: {a: {type: "string", title: "A"}}});
    const remote = resource({properties: {a: {title: "A", type: "string"}}, title: "Pages"});

    const changedLines = bucketModule
      .renderDetail(local, remote)
      .schema.split("\n")
      .filter(line => /^[+-]/.test(line) && !/^(\+\+\+|---)/.test(line));

    expect(changedLines).toEqual([]);
  });
});

describe("bucketModule order field", () => {
  it("does not report a bucket whose only difference is order", () => {
    expect(bucketModule.diffFields({title: "b", order: 39} as any, {title: "b"} as any)).toEqual(
      []
    );
    expect(
      bucketModule.diffFields({title: "b", order: 1} as any, {title: "b", order: 2} as any)
    ).toEqual([]);
  });

  it("still reports the other fields of a bucket whose order differs", () => {
    const local = {title: "b", order: 1, description: "new"} as any;
    const remote = {title: "b", order: 2, description: "old"} as any;
    expect(bucketModule.diffFields(local, remote)).toEqual(["description"]);
  });

  it("does not show order in the schema detail", () => {
    const local = {slug: "b", id: "1", data: {title: "b", description: "new"}} as any;
    const remote = {slug: "b", id: "1", data: {title: "b", description: "old", order: 39}} as any;
    expect(bucketModule.renderDetail(local, remote).schema).not.toContain("order");
  });
});

describe("bucketModule.diffFields array order", () => {
  it("ignores a reorder of required and indexes", () => {
    const local = {
      title: "b",
      required: ["a", "b"],
      indexes: [{definition: {a: 1}}, {definition: {b: 1}}]
    } as any;
    const remote = {
      title: "b",
      required: ["b", "a"],
      indexes: [{definition: {b: 1}}, {definition: {a: 1}}]
    } as any;
    expect(bucketModule.diffFields(local, remote)).toEqual([]);
  });

  it("ignores a reorder of required in nested object properties", () => {
    const property = (required: string[]) => ({
      type: "object",
      properties: {x: {type: "string"}, y: {type: "string"}},
      required
    });
    const local = {title: "b", properties: {p: property(["x", "y"])}} as any;
    const remote = {title: "b", properties: {p: property(["y", "x"])}} as any;
    expect(bucketModule.diffFields(local, remote)).toEqual([]);
  });

  it("still reports a really different required list", () => {
    const local = {title: "b", required: ["a", "b"]} as any;
    const remote = {title: "b", required: ["a", "c"]} as any;
    expect(bucketModule.diffFields(local, remote)).toEqual(["required"]);
  });

  it("still reports a reorder of enum, whose order is user-visible", () => {
    const withEnum = (values: string[]) =>
      ({title: "b", properties: {a: {type: "string", enum: values}}}) as any;
    expect(bucketModule.diffFields(withEnum(["x", "y"]), withEnum(["y", "x"]))).toEqual([
      "properties"
    ]);
  });

  it("shows no changed lines in the detail when only the array order differs", () => {
    const local = {slug: "b", id: "1", data: {title: "b", required: ["a", "b"]}} as any;
    const remote = {slug: "b", id: "1", data: {title: "b", required: ["b", "a"]}} as any;
    const changedLines = bucketModule
      .renderDetail(local, remote)
      .schema.split("\n")
      .filter(line => /^[+-]/.test(line) && !/^(\+\+\+|---)/.test(line));
    expect(changedLines).toEqual([]);
  });
});

describe("bucketModule.dependenciesOf", () => {
  const dependencies = (properties: object) =>
    bucketModule.dependenciesOf!({slug: "b", data: {title: "b", properties}});

  it("lists the buckets that relation properties point to", () => {
    expect(
      dependencies({
        project: {type: "relation", bucketId: "projects", relationType: "onetoone"},
        title: {type: "string"}
      })
    ).toEqual(["projects"]);
  });

  it("finds relations nested in objects and array items", () => {
    expect(
      dependencies({
        owner: {type: "object", properties: {user: {type: "relation", bucketId: "users"}}},
        tags: {type: "array", items: {type: "relation", bucketId: "tags"}}
      })
    ).toEqual(["users", "tags"]);
  });

  it("returns nothing without properties", () => {
    expect(bucketModule.dependenciesOf!({slug: "b", data: {title: "b"}})).toEqual([]);
  });
});
