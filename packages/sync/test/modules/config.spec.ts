import fs from "fs";
import os from "os";
import path from "path";
import yaml from "yaml";
import {
  applyPlan,
  buildPlan,
  configModule,
  countChanges,
  fetchToDisk,
  renderApplyMarkdown,
  renderPlanMarkdown,
  SyncReporter
} from "@spica-server/sync";

const USER = {_id: "1", module: "user", options: {verificationProcessMaxAttempt: 5}};
const IDENTITY = {_id: "2", module: "identity", options: {password: {minLength: 8}}};

const forbidden = () => Object.assign(new Error("Forbidden"), {status: 403});

const http = {get: jest.fn(), post: jest.fn(), put: jest.fn(), delete: jest.fn()} as any;

const reporter: SyncReporter = {
  task: (_label, op) => op(),
  progress: () => ({update() {}, succeed() {}, fail() {}}),
  warn: jest.fn()
};

describe("configModule", () => {
  let dir: string;

  beforeEach(() => {
    jest.clearAllMocks();
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "spica-config-test-"));
    http.get.mockResolvedValue([USER, IDENTITY]);
    http.put.mockResolvedValue({});
  });

  afterEach(() => fs.rmSync(dir, {recursive: true, force: true}));

  function writeLocal(module: string, options: object) {
    const folder = path.join(dir, "config", module);
    fs.mkdirSync(folder, {recursive: true});
    fs.writeFileSync(path.join(folder, "schema.yaml"), yaml.stringify(options));
  }

  const plan = () => buildPlan([configModule], http, dir, {reporter});

  it("maps each remote module to its options", async () => {
    const remotes = await configModule.readRemote(http);

    expect(http.get).toHaveBeenCalledWith("config");
    expect(remotes[0]).toEqual({slug: "user", id: "user", data: USER.options});
  });

  it("replaces the module config on create and update", async () => {
    writeLocal("user", {verificationProcessMaxAttempt: 3});
    writeLocal("custom", {});

    await applyPlan(await plan(), http);

    expect(http.put).toHaveBeenCalledWith("config/user", {verificationProcessMaxAttempt: 3});
    expect(http.put).toHaveBeenCalledWith("config/custom", {});
  });

  it("leaves remote modules without a local folder alone", async () => {
    const result = await plan();

    expect(countChanges(result)).toBe(0);
  });

  it.each([
    ["providerVerificationConfig", 0],
    ["resetPasswordProvider", 1]
  ])("plans a reorder of %s as %i change(s)", async (name, changes) => {
    const providers = [
      {provider: "email", strategy: "Otp"},
      {provider: "email", strategy: "MagicLink"}
    ];
    http.get.mockResolvedValue([{module: "user", options: {[name]: [...providers].reverse()}}]);
    writeLocal("user", {[name]: providers});

    expect(countChanges(await plan())).toBe(changes);
  });

  it("writes remote-only modules on fetch", async () => {
    const result = await buildPlan([configModule], http, dir, {
      detectRenames: false,
      includeUnmanaged: true
    });

    await fetchToDisk(result, http, dir);

    const file = path.join(dir, "config", "identity", "schema.yaml");
    expect(yaml.parse(fs.readFileSync(file, "utf-8"))).toEqual(IDENTITY.options);
  });

  it("skips the module with a warning when it can't be read", async () => {
    http.get.mockRejectedValue(forbidden());
    writeLocal("user", {});

    const result = await plan();

    const warning = "missing config:index permission, skipping config";
    expect(result.modules).toEqual([]);
    expect(result.warnings).toEqual([warning]);
    expect(reporter.warn).toHaveBeenCalledWith(warning);
    expect(renderPlanMarkdown(result)).toContain(warning);
  });

  it("keeps other read failures fatal", async () => {
    http.get.mockRejectedValue(new Error("boom"));

    await expect(plan()).rejects.toThrow("boom");
  });

  it("skips writes with one warning when they are forbidden", async () => {
    http.put.mockRejectedValue(forbidden());
    writeLocal("user", {});
    writeLocal("identity", {});
    const planned = await plan();

    const {errors, warnings, skipped} = await applyPlan(planned, http, {
      reporter,
      abortOnError: true
    });

    expect(errors).toEqual([]);
    expect(warnings).toEqual(["missing config:update permission, skipping config"]);
    expect(skipped).toHaveLength(2);
    expect(renderApplyMarkdown({plan: planned, errors, warnings, skipped})).toContain(
      "No changes. Nothing to apply."
    );
  });
});
