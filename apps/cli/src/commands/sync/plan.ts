import path from "path";
import {ActionParameters, Command, Program} from "@caporal/core";
import caporalCore from "@caporal/core";
const {CaporalValidator} = caporalCore;
import {httpService} from "../../http";
import {resolveSyncModules} from "../../value-store";
import {
  buildPlan,
  renderPlan,
  DEFAULT_CONCURRENCY,
  MODULE_NAMES,
  OUTPUT_FORMATS,
  OutputFormat,
  PLAN_EXIT_CODE,
  planExitCode,
  renderPlanMarkdown
} from "@spica-server/sync";
import {cliReporter} from "./reporter";
import {guard} from "../../guard";

async function plan({args, options}: ActionParameters) {
  try {
    const rootDir = path.resolve((args.dir as string | undefined) ?? process.cwd());
    guard.assert(rootDir);
    const detailed = !!options.detailed;
    const json = !!options.json;
    const format = options.format as OutputFormat;
    if (json && format === "markdown") {
      throw new Error("--json and --format markdown cannot be used together.");
    }
    const concurrency = options.concurrency as number;
    const moduleFilter = options.module
      ? (Array.isArray(options.module) ? options.module : [options.module]).map(String)
      : undefined;

    const modules = await resolveSyncModules(moduleFilter, rootDir, {
      skipSecretValues: !!options.skipSecretValues
    });
    const http = await httpService.createFromCurrentCtx();

    const p = await buildPlan(modules, http, rootDir, {
      detailed,
      reporter: cliReporter,
      concurrency
    });
    if (format === "markdown") {
      process.stdout.write(renderPlanMarkdown(p, {detailed}));
    } else {
      renderPlan(p, {detailed, json});
    }

    process.exitCode = options.detailedExitcode ? planExitCode(p) : PLAN_EXIT_CODE.NoChanges;
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(msg);
    process.exitCode = PLAN_EXIT_CODE.Error;
  }
}

export default function (program: Program): Command {
  return program
    .command(
      "plan",
      "Compare local project files with remote Spica resources and show planned changes."
    )
    .argument("[dir]", "Project directory (default: current working directory)")
    .option(
      "--detailed",
      "Show full unified diffs for changed resources instead of just field names.",
      {default: false}
    )
    .option("--json", "Output the plan as JSON (machine-readable).", {default: false})
    .option(
      "--format <format>",
      "Output format: text (default) or markdown, ready to post as is. Progress goes to stderr.",
      {default: "text", validator: OUTPUT_FORMATS}
    )
    .option(
      "--detailed-exitcode",
      "Exit with 0 when there are no changes, 1 on error and 2 when changes are planned.",
      {default: false}
    )
    .option(
      "--skip-secret-values",
      "Neither require nor compare secret values, so the plan can run without access to them.",
      {default: false}
    )
    .option("--concurrency <n>", "Maximum parallel API requests.", {
      default: DEFAULT_CONCURRENCY as number,
      validator: CaporalValidator.NUMBER
    })
    .option(
      "--module <name>",
      `Filter to specific module(s). Available: ${MODULE_NAMES.join(", ")}.`,
      {
        validator: MODULE_NAMES
      }
    )
    .action(plan);
}
