import path from "path";
import {ActionParameters, Command, Program} from "@caporal/core";
import caporalCore from "@caporal/core";
const {CaporalValidator} = caporalCore;
import {bold, green, red, yellow} from "colorette";
import {httpService} from "../../http";
import {resolveSyncModules} from "../../value-store";
import {
  applyPlan,
  buildPlan,
  countChanges,
  renderApplyMarkdown,
  renderPlan,
  withoutEntries,
  MODULE_NAMES,
  OUTPUT_FORMATS,
  OutputFormat,
  Plan
} from "@spica-server/sync";
import {confirm} from "./prompt";
import {cliReporter} from "./reporter";
import {guard} from "../../guard";

async function apply({args, options}: ActionParameters) {
  const format = options.format as OutputFormat;
  const markdown = format === "markdown";
  const log = (message: string) => {
    if (!markdown) console.log(message);
  };
  let plan: Plan | undefined;

  try {
    const rootDir = path.resolve((args.dir as string | undefined) ?? process.cwd());
    guard.assert(rootDir);
    if (markdown && !options.autoApprove) {
      throw new Error("--format markdown requires --auto-approve, because it has no prompt.");
    }
    const concurrency = options.concurrency as number;
    const detailed = !!options.detailed;
    const moduleFilter = options.module
      ? (Array.isArray(options.module) ? options.module : [options.module]).map(String)
      : undefined;

    const modules = await resolveSyncModules(moduleFilter, rootDir);
    const http = await httpService.createFromCurrentCtx();

    log(bold("\nBuilding plan…"));
    plan = await buildPlan(modules, http, rootDir, {
      detailed,
      reporter: cliReporter,
      concurrency
    });

    if (!markdown) renderPlan(plan, {detailed});

    if (countChanges(plan) === 0) {
      if (markdown) process.stdout.write(renderApplyMarkdown({plan, errors: []}));
      process.exitCode = 0;
      return;
    }

    if (!options.autoApprove) {
      const ok = await confirm("\nApply these changes?");
      if (!ok) {
        console.log(bold(yellow("Aborted. No changes were applied.")));
        process.exitCode = 1;
        return;
      }
    }

    log(bold("\nApplying changes…"));
    const {errors, warnings, skipped} = await applyPlan(plan, http, {
      concurrency,
      abortOnError: !!options.abortOnError,
      reporter: cliReporter
    });

    if (markdown) {
      process.stdout.write(renderApplyMarkdown({plan, errors, warnings, skipped}));
    } else if (errors.length) {
      console.log(bold(yellow(`\n⚠  Completed with ${errors.length} error(s):`)));
      for (const e of errors) console.log(`   ${red("✗")} ${e}`);
    } else {
      const applied = withoutEntries(plan, skipped);
      const c = applied.modules.reduce((n, m) => n + m.creates.length, 0);
      const u = applied.modules.reduce((n, m) => n + m.updates.length, 0);
      const d = applied.modules.reduce((n, m) => n + m.deletes.length, 0);
      console.log(
        bold(green(`\n✓ Apply completed.`)) +
          `  ${green(`+${c} created`)}  ${yellow(`~${u} updated`)}  ${red(`-${d} deleted`)}`
      );
    }
    process.exitCode = errors.length ? 1 : 0;
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    if (markdown) {
      process.stdout.write(
        renderApplyMarkdown({plan: plan ?? {modules: []}, errors: [], fatal: msg})
      );
    } else {
      console.error(bold(red(`✗ ${msg}`)));
    }
    process.exitCode = 1;
  }
}

export default function (program: Program): Command {
  return program
    .command(
      "apply",
      "Detect changes between local project files and remote Spica resources and apply them."
    )
    .argument("[dir]", "Project directory (default: current working directory)")
    .option("--auto-approve, -y", "Skip confirmation prompt and apply immediately.", {
      default: false
    })
    .option("--concurrency <n>", "Maximum parallel API requests.", {
      default: 5 as number,
      validator: CaporalValidator.NUMBER
    })
    .option(
      "--format <format>",
      "Output format: text (default) or markdown, ready to post as is. Requires --auto-approve; progress goes to stderr.",
      {default: "text", validator: OUTPUT_FORMATS}
    )
    .option("--abort-on-error", "Stop immediately if any operation fails.", {default: false})
    .option("--detailed", "Show full unified diffs in the plan before applying.", {default: false})
    .option(
      "--module <name>",
      `Filter to specific module(s). Available: ${MODULE_NAMES.join(", ")}.`,
      {
        validator: MODULE_NAMES
      }
    )
    .action(apply);
}
