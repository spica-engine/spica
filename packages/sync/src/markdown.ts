import {countChanges, withoutEntries} from "./planner";
import {Plan, PlanEntry} from "./types";

export type OutputFormat = "text" | "markdown";
export const OUTPUT_FORMATS: OutputFormat[] = ["text", "markdown"];

export interface PlanMarkdownOptions {
  detailed?: boolean;
}

export interface ApplyMarkdownResult {
  plan: Plan;
  errors: string[];
  /** Set when the run stopped before finishing, e.g. with --abort-on-error. */
  fatal?: string;
  /** Warnings raised while applying; the plan's own are always included. */
  warnings?: string[];
  skipped?: PlanEntry[];
}

function warningSections(...warnings: (string[] | undefined)[]): string[] {
  const lines = warnings.flatMap(list => list ?? []);
  return lines.length ? [lines.map(w => `> ⚠ ${w}`).join("\n>\n")] : [];
}

function totals(plan: Plan) {
  const sum = (key: "creates" | "updates" | "deletes") =>
    plan.modules.reduce((n, m) => n + m[key].length, 0);
  return {creates: sum("creates"), updates: sum("updates"), deletes: sum("deletes")};
}

function fence(content: string): string {
  const longest = Math.max(0, ...(content.match(/`+/g) ?? []).map(run => run.length));
  return "`".repeat(Math.max(3, longest + 1));
}

function block(content: string, lang = ""): string {
  const f = fence(content);
  return `${f}${lang}\n${content}\n${f}`;
}

function diffLine(marker: "+" | "-" | "!", e: PlanEntry): string {
  return `${marker} ${e.slug}  ${e.summary}${marker === "!" ? `  [${e.changedFields.join(", ")}]` : ""}`;
}

function bodyLines(diff: string): string[] {
  return diff
    .split("\n")
    .filter(
      line =>
        line !== "" &&
        !line.startsWith("Index:") &&
        !line.startsWith("====") &&
        !line.startsWith("--- ") &&
        !line.startsWith("+++ ") &&
        !line.startsWith("\\ No newline")
    )
    .map(line => (/^[+\-]/.test(line) ? line : `  ${line}`));
}

function totalsLine(plan: Plan, verbs: [string, string, string]): string {
  const t = totals(plan);
  return `**Plan:** \`+${t.creates}\` ${verbs[0]}, \`~${t.updates}\` ${verbs[1]}, \`-${t.deletes}\` ${verbs[2]}`;
}

export function renderPlanMarkdown(plan: Plan, opts: PlanMarkdownOptions = {}): string {
  if (countChanges(plan) === 0) {
    const sections = ["### Spica plan", "No changes. Local state matches remote."];
    return [...sections, ...warningSections(plan.warnings)].join("\n\n") + "\n";
  }

  const sections: string[] = [
    "### Spica plan",
    totalsLine(plan, ["to create", "to update", "to delete"]),
    ...warningSections(plan.warnings)
  ];

  for (const {module: mod, creates, updates, deletes} of plan.modules) {
    if (!creates.length && !updates.length && !deletes.length) continue;
    const lines: string[] = [];
    for (const e of creates) lines.push(diffLine("+", e));
    for (const e of updates) {
      lines.push(diffLine("!", e));
      if (!opts.detailed) continue;
      for (const [section, diff] of Object.entries(e.diffs)) {
        if (!diff) continue;
        lines.push(`  ${section}:`, ...bodyLines(diff));
      }
    }
    for (const e of deletes) lines.push(diffLine("-", e));
    sections.push(`#### ${mod.displayName}`, block(lines.join("\n"), "diff"));
  }

  return sections.join("\n\n") + "\n";
}

export function renderApplyMarkdown({
  plan,
  errors,
  fatal,
  warnings,
  skipped
}: ApplyMarkdownResult): string {
  const t = totals(withoutEntries(plan, skipped));
  const planned = t.creates + t.updates + t.deletes;
  const failed = errors.length;
  const succeeded = Math.max(0, planned - failed);
  const sections: string[] = ["### Spica apply"];

  if (fatal) {
    sections.push(`**Failed:** ${fatal}`);
  } else if (planned === 0) {
    sections.push("No changes. Nothing to apply.");
  } else if (failed) {
    sections.push(
      `**Completed with ${failed} failure(s):** ${succeeded} of ${planned} operation(s) succeeded.`
    );
  } else {
    sections.push(`**Apply completed:** ${planned} operation(s) succeeded.`);
  }

  if (planned > 0) {
    sections.push(
      `Planned: \`+${t.creates}\` created, \`~${t.updates}\` updated, \`-${t.deletes}\` deleted`
    );
  }
  if (failed) {
    sections.push("#### Failures", errors.map(e => `- ${e.replace(/\n/g, " ")}`).join("\n"));
  }
  sections.push(...warningSections(plan.warnings, warnings));
  return sections.join("\n\n") + "\n";
}
