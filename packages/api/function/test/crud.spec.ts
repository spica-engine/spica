import {DuplicateKeyError, withId} from "@spica-server/data";
import {ObjectId} from "@spica-server/database-testing";
import * as CRUD from "@spica-server/function/src/crud";

describe("CRUD worker refresh", () => {
  const fnId = new ObjectId();
  const fn = withId({name: "my-function", language: "typescript"}, fnId) as any;

  let fs: {findById: jest.Mock};
  let engine: Record<string, jest.Mock>;

  beforeEach(() => {
    fs = {findById: jest.fn().mockResolvedValue(fn)};
    engine = {
      storeAssets: jest.fn((_fn, _filename, op) => op()),
      getIndexFilename: jest.fn().mockReturnValue("index.ts"),
      update: jest.fn().mockResolvedValue(undefined),
      build: jest.fn().mockResolvedValue(undefined),
      installPackages: jest.fn().mockResolvedValue(undefined),
      removePackage: jest.fn().mockResolvedValue(undefined),
      read: jest.fn().mockResolvedValue("{}"),
      readLockfile: jest.fn().mockResolvedValue(Buffer.from("lock")),
      refreshWithDependents: jest.fn().mockResolvedValue(undefined),
      applyChangePlan: jest.fn().mockResolvedValue(undefined)
    };
  });

  // Peers refresh themselves from the asset watcher once their copy is rebuilt; a replicated
  // refresh would reach them before that and preload the old build.
  // The functions importing it are refreshed along with it, since their workers hold its code too.
  function expectLocalRefreshOnly() {
    expect(engine.refreshWithDependents).toHaveBeenCalledTimes(1);
    expect(engine.refreshWithDependents).toHaveBeenCalledWith(fn);
    expect(engine.applyChangePlan).not.toHaveBeenCalled();
  }

  it("should refresh only the local replica after writing the index", async () => {
    await CRUD.index.write(fs as any, engine as any, fnId, "export default () => {}");

    expectLocalRefreshOnly();
  });

  describe("when the build rejects the index", () => {
    const diagnostics = [{code: 2322}];

    beforeEach(() => {
      engine.restoreIndex = jest.fn().mockResolvedValue(undefined);
      engine.build.mockRejectedValue(diagnostics);
    });

    it("should put the previous index back and surface the diagnostics", async () => {
      engine.read.mockResolvedValue("export default () => 1;");

      await expect(
        CRUD.index.write(fs as any, engine as any, fnId, "let a: number = 'x'")
      ).rejects.toBe(diagnostics);

      expect(engine.restoreIndex).toHaveBeenCalledWith(fn, "export default () => 1;");
    });

    it("should remove the index of a function that had none", async () => {
      engine.read.mockRejectedValue("Not Found");

      await expect(
        CRUD.index.write(fs as any, engine as any, fnId, "let a: number = 'x'")
      ).rejects.toBe(diagnostics);

      expect(engine.restoreIndex).toHaveBeenCalledWith(fn, null);
    });
  });

  it("should refresh only the local replica after installing dependencies", async () => {
    await CRUD.dependencies.install(engine as any, fn, ["left-pad@1.3.0"]);

    expectLocalRefreshOnly();
  });

  it("should refresh only the local replica after uninstalling dependencies", async () => {
    await CRUD.dependencies.uninstall(engine as any, fn, ["left-pad"]);

    expectLocalRefreshOnly();
  });
});

describe("CRUD dependency assets", () => {
  const fn = withId({name: "my-function", language: "typescript"}, new ObjectId()) as any;
  const lockfile = Buffer.from("lock");

  let engine: Record<string, jest.Mock>;
  let stored: Array<{filename: string; data: Buffer}>;

  beforeEach(() => {
    stored = [];
    engine = {
      storeAssets: jest.fn(async (_fn, filename, op) => {
        stored.push({filename, data: await op()});
      }),
      installPackages: jest.fn().mockResolvedValue(undefined),
      removePackage: jest.fn().mockResolvedValue(undefined),
      read: jest.fn().mockResolvedValue('{"name":"my-function"}'),
      readLockfile: jest.fn().mockResolvedValue(lockfile),
      refreshWithDependents: jest.fn().mockResolvedValue(undefined)
    };
  });

  const operations = [
    ["installing", () => CRUD.dependencies.install(engine as any, fn, ["left-pad@1.3.0"])],
    ["uninstalling", () => CRUD.dependencies.uninstall(engine as any, fn, ["left-pad"])]
  ] as const;

  for (const [name, run] of operations) {
    it(`should store package.json and then the lockfile after ${name} dependencies`, async () => {
      await run();

      expect(stored).toEqual([
        {filename: "package.json", data: Buffer.from('{"name":"my-function"}')},
        {filename: "package-lock.json", data: lockfile}
      ]);
    });

    it(`should skip the lockfile and still succeed when it is missing after ${name} dependencies`, async () => {
      engine.readLockfile.mockResolvedValue(null);

      await run();

      expect(stored.map(({filename}) => filename)).toEqual(["package.json"]);
      expect(engine.refreshWithDependents).toHaveBeenCalledTimes(1);
    });
  }

  it("should read the lockfile only after the packages are installed", async () => {
    await CRUD.dependencies.install(engine as any, fn, ["left-pad@1.3.0"]);

    expect(engine.installPackages.mock.invocationCallOrder[0]).toBeLessThan(
      engine.readLockfile.mock.invocationCallOrder[0]
    );
  });
});

describe("CRUD resource reference removal", () => {
  const fnId = new ObjectId();
  const resourceId = new ObjectId();

  let fs: {removeEnvVar: jest.Mock; removeSecret: jest.Mock};
  let engine: Record<string, jest.Mock>;

  beforeEach(() => {
    fs = {
      removeEnvVar: jest.fn().mockResolvedValue(withId({}, fnId)),
      removeSecret: jest.fn().mockResolvedValue(withId({}, fnId))
    };
    engine = {
      applyChangePlan: jest.fn().mockResolvedValue(undefined),
      refreshLocally: jest.fn().mockResolvedValue(undefined)
    };
  });

  it("should pull the env var without refreshing workers", async () => {
    await CRUD.environment.removeReference(fs as any, fnId, resourceId);

    expect(fs.removeEnvVar).toHaveBeenCalledWith(fnId, resourceId);
    expect(engine.applyChangePlan).not.toHaveBeenCalled();
  });

  it("should pull the secret without refreshing workers", async () => {
    await CRUD.secret.removeReference(fs as any, fnId, resourceId);

    expect(fs.removeSecret).toHaveBeenCalledWith(fnId, resourceId);
    expect(engine.applyChangePlan).not.toHaveBeenCalled();
  });

  it("should throw when the function does not exist", async () => {
    fs.removeEnvVar.mockResolvedValue(null);

    await expect(CRUD.environment.removeReference(fs as any, fnId, resourceId)).rejects.toThrow(
      "not found"
    );
  });

  it("should still broadcast the refresh when ejecting through the endpoint", async () => {
    const ss = {findById: jest.fn().mockResolvedValue(withId({key: "API_KEY"}, resourceId))};

    await CRUD.secret.eject(fs as any, ss as any, fnId, engine as any, resourceId);

    expect(engine.applyChangePlan).toHaveBeenCalledTimes(1);
    expect(engine.refreshLocally).not.toHaveBeenCalled();
  });
});

describe("CRUD replace rename", () => {
  const id = new ObjectId();
  const previous = withId({name: "before", language: "javascript", timeout: 10, triggers: {}}, id);

  let fs: {updateById: jest.Mock; replaceById: jest.Mock};
  let engine: {moveAssets: jest.Mock; applyChangePlan: jest.Mock};

  beforeEach(() => {
    fs = {
      updateById: jest.fn().mockResolvedValue({...previous}),
      replaceById: jest.fn().mockResolvedValue(1)
    };
    engine = {
      moveAssets: jest.fn().mockResolvedValue(undefined),
      applyChangePlan: jest.fn().mockResolvedValue(undefined)
    };
  });

  const replace = (changes: object) =>
    CRUD.replace(
      fs as any,
      engine as any,
      {...previous, ...withId({}, id.toHexString()), ...changes} as any
    );

  it("should move the assets before applying a plan that renames the directory", async () => {
    await replace({name: "after"});

    expect(engine.moveAssets).toHaveBeenCalledWith(
      expect.objectContaining({name: "before"}),
      "after"
    );
    expect(engine.applyChangePlan.mock.calls[0][0].rename).toEqual([{from: "before", to: "after"}]);
  });

  it("should not move assets when the name is unchanged", async () => {
    await replace({timeout: 20});

    expect(engine.moveAssets).not.toHaveBeenCalled();
    expect(engine.applyChangePlan).toHaveBeenCalledTimes(1);
  });

  it("should restore the previous document and skip the plan when moving the assets fails", async () => {
    engine.moveAssets.mockRejectedValue(new Error("bucket unavailable"));

    await expect(replace({name: "after"})).rejects.toThrow(
      "Failed to move the files of function before to after: bucket unavailable"
    );

    expect(fs.replaceById).toHaveBeenCalledWith(id, expect.objectContaining({name: "before"}));
    expect(engine.applyChangePlan).not.toHaveBeenCalled();
  });

  it("should reject a name that is already taken as a bad request", async () => {
    fs.updateById.mockRejectedValue(new DuplicateKeyError("duplicate", {name: "after"}));

    await expect(replace({name: "after"})).rejects.toMatchObject({
      status: 400,
      message: "Value of the property .name should unique across all documents."
    });
    expect(engine.moveAssets).not.toHaveBeenCalled();
  });
});
