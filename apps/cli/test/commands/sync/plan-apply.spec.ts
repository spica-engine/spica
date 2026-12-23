import path from "path";
import caporalCore from "@caporal/core";
const {Program} = caporalCore;

const src = (file: string) => path.resolve(process.cwd(), "src", file) + ".ts";
const sync = {
  ...(await import("@spica-server/sync")),
  buildPlan: jest.fn(),
  applyPlan: jest.fn(),
  renderPlan: jest.fn()
};
const resolveSyncModules = jest.fn();
const createFromCurrentCtx = jest.fn();
const guard = {assert: jest.fn()};
const confirm = jest.fn();

jest.unstable_mockModule("@spica-server/sync", () => sync);
jest.unstable_mockModule(src("value-store"), () => ({resolveSyncModules}));
jest.unstable_mockModule(src("http"), () => ({httpService: {createFromCurrentCtx}}));
jest.unstable_mockModule(src("guard"), () => ({guard}));
jest.unstable_mockModule(src("commands/sync/prompt"), () => ({confirm}));

const {default: planCommand} = await import("../../../src/commands/sync/plan");
const {default: applyCommand} = await import("../../../src/commands/sync/apply");

function capture(command: (program: any) => any) {
  let action: Function = () => {};
  const chain: any = new Proxy(
    {},
    {
      get: (_t, prop) =>
        prop === "action" ? (fn: Function) => ((action = fn), chain) : () => chain
    }
  );
  command(chain);
  return action as (params: any) => Promise<void>;
}

const changedPlan = {
  modules: [
    {
      module: {displayName: "Buckets"},
      creates: [{slug: "a", summary: "A", changedFields: [], diffs: {}}],
      updates: [],
      deletes: []
    }
  ]
} as any;
const emptyPlan = {modules: []} as any;

const silentLogger = {info() {}, warn() {}, error() {}, debug() {}, log() {}} as any;

describe("plan/apply commands", () => {
  let out: string;
  const runPlan = capture(planCommand);
  const runApply = capture(applyCommand);
  const base = {args: {}, options: {format: "text", concurrency: 1}};

  beforeEach(() => {
    out = "";
    process.exitCode = undefined;
    jest.spyOn(process.stdout, "write").mockImplementation((s: any) => ((out += s), true));
    jest.spyOn(console, "log").mockImplementation((...a) => void (out += a.join("") + "\n"));
    jest.spyOn(console, "error").mockImplementation(() => {});
    guard.assert.mockReset();
    resolveSyncModules.mockResolvedValue([]);
    createFromCurrentCtx.mockResolvedValue({});
    confirm.mockReset();
    sync.renderPlan.mockReset();
    sync.buildPlan.mockResolvedValue(emptyPlan);
    sync.applyPlan.mockResolvedValue({errors: []});
  });
  afterEach(() => {
    jest.restoreAllMocks();
    sync.buildPlan.mockReset();
    sync.applyPlan.mockReset();
    process.exitCode = undefined;
  });

  describe("plan exit codes", () => {
    it("is 0 with no changes", async () => {
      await runPlan({...base, options: {...base.options, detailedExitcode: true}});
      expect(process.exitCode).toBe(0);
    });

    it("is 2 with changes and --detailed-exitcode", async () => {
      sync.buildPlan.mockResolvedValue(changedPlan);
      await runPlan({...base, options: {...base.options, detailedExitcode: true}});
      expect(process.exitCode).toBe(2);
    });

    it("is 0 with changes without --detailed-exitcode", async () => {
      sync.buildPlan.mockResolvedValue(changedPlan);
      await runPlan(base);
      expect(process.exitCode).toBe(0);
    });

    it("is 1 on error", async () => {
      sync.buildPlan.mockRejectedValue(new Error("boom"));
      await runPlan(base);
      expect(process.exitCode).toBe(1);
    });

    it("rejects --json with --format markdown", async () => {
      await runPlan({...base, options: {...base.options, json: true, format: "markdown"}});
      expect(process.exitCode).toBe(1);
      expect(sync.buildPlan).not.toHaveBeenCalled();
    });

    it("writes only the markdown document to stdout", async () => {
      sync.buildPlan.mockResolvedValue(changedPlan);
      await runPlan({...base, options: {...base.options, format: "markdown"}});
      expect(out).toMatch(/^### Spica plan\n/);
      expect(out).toContain("```diff\n+ a  A\n```");
    });
  });

  describe("--skip-secret-values", () => {
    it.each([true, false])("passes %s on to value resolution", async skipSecretValues => {
      await runPlan({...base, options: {...base.options, skipSecretValues}});
      expect(resolveSyncModules).toHaveBeenLastCalledWith(undefined, expect.any(String), {
        skipSecretValues
      });
    });

    it("is not an apply option", async () => {
      const program = new Program();
      program.logger(silentLogger);
      applyCommand(program);
      await expect(program.run(["apply", "--skip-secret-values"])).rejects.toThrow(
        "--skip-secret-values"
      );
    });
  });

  describe("apply exit codes", () => {
    const yes = {...base.options, autoApprove: true};

    it("is 0 with no changes", async () => {
      await runApply({...base, options: yes});
      expect(process.exitCode).toBe(0);
    });

    it("is 0 on success", async () => {
      sync.buildPlan.mockResolvedValue(changedPlan);
      await runApply({...base, options: yes});
      expect(process.exitCode).toBe(0);
    });

    it("is 1 when operations fail and lists them in markdown", async () => {
      sync.buildPlan.mockResolvedValue(changedPlan);
      sync.applyPlan.mockResolvedValue({errors: ["Creating Buckets: a: boom"]});
      await runApply({...base, options: {...yes, format: "markdown"}});
      expect(process.exitCode).toBe(1);
      expect(out).toContain("**Completed with 1 failure(s):**");
      expect(out).toContain("- Creating Buckets: a: boom");
    });

    it("is 1 when the user declines", async () => {
      sync.buildPlan.mockResolvedValue(changedPlan);
      confirm.mockResolvedValue(false);
      await runApply(base);
      expect(process.exitCode).toBe(1);
      expect(sync.applyPlan).not.toHaveBeenCalled();
    });

    it("is 1 when applying throws, e.g. --abort-on-error", async () => {
      sync.buildPlan.mockResolvedValue(changedPlan);
      sync.applyPlan.mockRejectedValue(new Error("aborted"));
      await runApply({...base, options: {...yes, abortOnError: true}});
      expect(process.exitCode).toBe(1);
    });

    it("is 1 and reports in markdown when setup fails", async () => {
      createFromCurrentCtx.mockRejectedValue(new Error("no context"));
      await runApply({...base, options: {...yes, format: "markdown"}});
      expect(process.exitCode).toBe(1);
      expect(out).toContain("**Failed:** no context");
    });

    it("requires --auto-approve for markdown", async () => {
      await runApply({...base, options: {...base.options, format: "markdown"}});
      expect(process.exitCode).toBe(1);
      expect(sync.buildPlan).not.toHaveBeenCalled();
    });
  });
});
