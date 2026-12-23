import {bold, cyan, dim, green, red, yellow} from "colorette";
import isEqual from "lodash/isEqual.js";
import {createTwoFilesPatch} from "diff";
import yaml from "yaml";
import {SyncHttpClient} from "./http";
import {limitConcurrency, mapWithConcurrency} from "./concurrency";
import {SyncReporter, silentReporter} from "./reporter";
import {omit} from "./fs-utils";
import {sortUnorderedArrays} from "./unordered";
import {ResourceSource} from "./source";
import {MissingValuesError} from "./values";
import {isSkippable, skipWarning} from "./permission";
import {
  ChangeKind,
  DEFAULT_CONCURRENCY,
  LocalResource,
  ModulePlan,
  Plan,
  PlanEntry,
  RemoteResource,
  ResourceModule
} from "./types";

// ─── Build ────────────────────────────────────────────────────────────────────

export interface BuildPlanOptions {
  concurrency?: number;
  detailed?: boolean;
  detectRenames?: boolean;
  /** Keep remote-only resources of `unmanagedWhenAbsent` modules; fetching writes them. */
  includeUnmanaged?: boolean;
  reporter?: SyncReporter;
  /** Where local files are read from; defaults to the disk under `rootDir`. */
  source?: ResourceSource;
}

export async function buildPlan(
  modules: ResourceModule[],
  unlimitedHttp: SyncHttpClient,
  rootDir: string,
  options: BuildPlanOptions = {}
): Promise<Plan> {
  const {
    detailed = false,
    detectRenames = true,
    includeUnmanaged = false,
    reporter = silentReporter,
    concurrency = DEFAULT_CONCURRENCY,
    source
  } = options;
  const http = limitConcurrency(unlimitedHttp, concurrency);
  const modulePlans: ModulePlan[] = [];
  const missingValues: string[] = [];
  const warnings: string[] = [];

  for (const mod of modules) {
    let readWarning: string | undefined;
    const [locals, remotes] = await Promise.all([
      reporter.task<LocalResource[]>(`Reading local ${mod.displayName} files`, () =>
        mod.readLocal(rootDir, source)
      ),
      reporter.task<RemoteResource[] | undefined>(`Fetching remote ${mod.displayName}`, () =>
        mod.readRemote(http).catch(error => {
          if (!isSkippable(mod, error)) throw error;
          readWarning = skipWarning(mod, error);
          return undefined;
        })
      )
    ]);

    // Planning against an empty remote would let `fetch --clean` delete the local folders.
    if (!remotes) {
      warnings.push(readWarning!);
      reporter.warn(readWarning!);
      continue;
    }

    const localBySlug = new Map(locals.map(l => [l.slug, l]));
    const remoteBySlug = new Map(remotes.map(r => [r.slug, r]));
    missingValues.push(...findMissingValues(mod, locals, remoteBySlug));

    const creates: PlanEntry[] = [];
    const updates: PlanEntry[] = [];
    const deletes: PlanEntry[] = [];

    for (const local of locals) {
      const remote = remoteBySlug.get(local.slug);
      if (!remote) {
        creates.push({
          kind: ChangeKind.Create,
          slug: local.slug,
          summary: mod.summaryLine(local),
          changedFields: [],
          diffs: {},
          local,
          remote: undefined
        });
      } else {
        const changedFields = mod.diffFields(local.data, remote.data);
        if (changedFields.length > 0) {
          updates.push({
            kind: ChangeKind.Update,
            slug: local.slug,
            summary: mod.summaryLine(local),
            changedFields,
            diffs: detailed ? mod.renderDetail(local, remote) : {},
            local,
            remote
          });
        }
      }
    }

    for (const remote of remotes) {
      if (mod.unmanagedWhenAbsent && !includeUnmanaged) break;
      if (!localBySlug.has(remote.slug)) {
        deletes.push({
          kind: ChangeKind.Delete,
          slug: remote.slug,
          summary: mod.summaryLine(remote),
          changedFields: [],
          diffs: {},
          local: undefined,
          remote
        });
      }
    }

    // ── Rename reconciliation ─────────────────────────────────────────────────
    // Only applicable for apply/plan (local → remote direction).
    // In fetch mode, promoting a rename to an update would leave the old local
    // folder on disk while writing the new-named folder — causing duplicates.
    if (detectRenames && mod.extractLocalId) {
      const deleteByRemoteId = new Map(deletes.map(e => [e.remote!.id, e]));
      const remainingCreates: PlanEntry[] = [];
      const promotedRemoteIds = new Set<string>();

      for (const create of creates) {
        const localId = mod.extractLocalId(create.local!.data);
        const matchedDelete = localId ? deleteByRemoteId.get(localId) : undefined;
        if (matchedDelete) {
          promotedRemoteIds.add(matchedDelete.remote!.id);
          const changedFields = mod.diffFields(create.local!.data, matchedDelete.remote!.data);
          updates.push({
            kind: ChangeKind.Update,
            slug: create.slug,
            summary: mod.summaryLine(create.local!),
            changedFields,
            diffs: detailed ? mod.renderDetail(create.local!, matchedDelete.remote!) : {},
            local: create.local,
            remote: matchedDelete.remote
          });
        } else {
          remainingCreates.push(create);
        }
      }

      creates.splice(0, creates.length, ...remainingCreates);
      deletes.splice(
        0,
        deletes.length,
        ...deletes.filter(e => !promotedRemoteIds.has(e.remote!.id))
      );
    }

    modulePlans.push({module: mod, creates, updates, deletes});
  }

  if (missingValues.length) throw new MissingValuesError(missingValues);

  return {modules: modulePlans, warnings};
}

function findMissingValues(
  mod: ResourceModule,
  locals: LocalResource[],
  remoteBySlug: Map<string, RemoteResource>
): string[] {
  if (!mod.missingValue) return [];
  return locals
    .filter(local => mod.missingValue!(local.data, remoteBySlug.get(local.slug)?.data))
    .map(local => `${mod.name}/${local.slug}`);
}

export function countChanges(plan: Plan): number {
  return plan.modules.reduce(
    (n, m) => n + m.creates.length + m.updates.length + m.deletes.length,
    0
  );
}

export function withoutEntries(plan: Plan, entries: PlanEntry[] = []): Plan {
  if (!entries.length) return plan;
  const keep = (list: PlanEntry[]) => list.filter(entry => !entries.includes(entry));
  return {
    ...plan,
    modules: plan.modules.map(mp => ({
      module: mp.module,
      creates: keep(mp.creates),
      updates: keep(mp.updates),
      deletes: keep(mp.deletes)
    }))
  };
}

export const PLAN_EXIT_CODE = {NoChanges: 0, Error: 1, HasChanges: 2} as const;

export function planExitCode(plan: Plan): number {
  return countChanges(plan) > 0 ? PLAN_EXIT_CODE.HasChanges : PLAN_EXIT_CODE.NoChanges;
}

export interface RenderOptions {
  detailed?: boolean;
  json?: boolean;
  /**
   * When true, render from the fetch perspective:
   *   plan.deletes (remote-only) → "+" will be written to disk
   *   plan.updates (differ)      → "~" will be overwritten on disk
   *   plan.creates (local-only)  → "-" will be deleted from disk (only when clean is also true)
   */
  fetchMode?: boolean;
  /** When true (fetch --clean), include stale local-only entries in the plan output. */
  clean?: boolean;
}

export function renderPlan(plan: Plan, opts: RenderOptions = {}): void {
  if (opts.json) {
    const output = plan.modules.map(mp => ({
      module: mp.module.name,
      creates: mp.creates.map(e => ({slug: e.slug, summary: e.summary})),
      updates: mp.updates.map(e => ({
        slug: e.slug,
        summary: e.summary,
        changedFields: e.changedFields
      })),
      deletes: mp.deletes.map(e => ({slug: e.slug, summary: e.summary}))
    }));
    console.log(JSON.stringify(output, null, 2));
    return;
  }

  if (opts.fetchMode) {
    // Fetch perspective: deletes=new writes, updates=overwrites, creates=stale deletes (only with --clean)
    const toWrite = plan.modules.reduce((n, m) => n + m.deletes.length, 0);
    const toUpdate = plan.modules.reduce((n, m) => n + m.updates.length, 0);
    const toDelete = opts.clean ? plan.modules.reduce((n, m) => n + m.creates.length, 0) : 0;
    const totalChanges = toWrite + toUpdate + toDelete;

    if (totalChanges === 0) {
      console.log(bold(green("\n✓ No changes detected. Local files already match remote.")));
      return;
    }

    for (const mp of plan.modules) {
      const {module: mod, creates, updates, deletes} = mp;
      if (!creates.length && !updates.length && !deletes.length) continue;

      const staleCount = opts.clean ? creates.length : 0;
      console.log(
        `\n${bold(cyan(`── ${mod.displayName.toUpperCase()} ──`))}  ${summaryBadges(deletes.length, updates.length, staleCount)}`
      );

      for (const e of deletes) {
        console.log(`  ${green("+")} ${bold(e.slug)}  ${dim(e.summary)}`);
      }
      for (const e of updates) {
        console.log(
          `  ${yellow("~")} ${bold(e.slug)}  ${dim(e.summary)}  ${yellow(`[${e.changedFields.join(", ")}]`)}`
        );
        if (opts.detailed) {
          for (const [section, diff] of Object.entries(e.diffs)) {
            if (!diff) continue;
            console.log(`      ${bold(section)}:`);
            renderUnifiedDiff(diff, true);
          }
        }
      }
      if (opts.clean) {
        for (const e of creates) {
          console.log(`  ${red("-")} ${bold(e.slug)}  ${dim(e.summary)}`);
        }
      }
    }

    console.log(
      `\n${bold("Plan:")}  ${green(`+${toWrite} to write`)}   ${yellow(`~${toUpdate} to update`)}   ${red(`-${toDelete} to delete`)}`
    );

    if (!opts.detailed && toUpdate > 0) {
      console.log(`  ${dim("Run with --detailed to see full diffs.")}`);
    }
    return;
  }

  const totalCreates = plan.modules.reduce((n, m) => n + m.creates.length, 0);
  const totalUpdates = plan.modules.reduce((n, m) => n + m.updates.length, 0);
  const totalDeletes = plan.modules.reduce((n, m) => n + m.deletes.length, 0);
  const totalChanges = totalCreates + totalUpdates + totalDeletes;

  if (totalChanges === 0) {
    console.log(bold(green("\n✓ No changes detected. Local state matches remote.")));
    return;
  }

  for (const mp of plan.modules) {
    const {module: mod, creates, updates, deletes} = mp;
    if (!creates.length && !updates.length && !deletes.length) continue;

    console.log(
      `\n${bold(cyan(`── ${mod.displayName.toUpperCase()} ──`))}  ${summaryBadges(creates.length, updates.length, deletes.length)}`
    );

    for (const e of creates) {
      console.log(`  ${green("+")} ${bold(e.slug)}  ${dim(e.summary)}`);
    }
    for (const e of updates) {
      console.log(
        `  ${yellow("~")} ${bold(e.slug)}  ${dim(e.summary)}  ${yellow(`[${e.changedFields.join(", ")}]`)}`
      );
      if (opts.detailed) {
        for (const [section, diff] of Object.entries(e.diffs)) {
          if (!diff) continue;
          console.log(`      ${bold(section)}:`);
          renderUnifiedDiff(diff);
        }
      }
    }
    for (const e of deletes) {
      console.log(`  ${red("-")} ${bold(e.slug)}  ${dim(e.summary)}`);
    }
  }

  console.log(
    `\n${bold("Plan:")}  ${green(`+${totalCreates} to create`)}   ${yellow(`~${totalUpdates} to update`)}   ${red(`-${totalDeletes} to delete`)}`
  );

  if (!opts.detailed && totalUpdates > 0) {
    console.log(`  ${dim("Run with --detailed to see full diffs.")}`);
  }
}

function summaryBadges(c: number, u: number, d: number): string {
  const parts: string[] = [];
  if (c) parts.push(green(`+${c}`));
  if (u) parts.push(yellow(`~${u}`));
  if (d) parts.push(red(`-${d}`));
  return parts.join("  ");
}

function renderUnifiedDiff(diff: string, reversed = false): void {
  for (const line of diff.split("\n")) {
    if (line.startsWith("+")) {
      process.stdout.write((reversed ? red : green)("      " + line) + "\n");
    } else if (line.startsWith("-")) {
      process.stdout.write((reversed ? green : red)("      " + line) + "\n");
    } else {
      process.stdout.write(dim("      " + line) + "\n");
    }
  }
}

// ─── Apply ────────────────────────────────────────────────────────────────────

export interface ApplyOptions {
  concurrency?: number;
  abortOnError?: boolean;
  reporter?: SyncReporter;
}

interface ApplyTask {
  entry: PlanEntry;
  label: string;
  slug: string;
  run: () => Promise<void>;
  dependsOn: ApplyTask[];
}

export async function applyPlan(
  plan: Plan,
  unlimitedHttp: SyncHttpClient,
  opts: ApplyOptions = {}
): Promise<{errors: string[]; warnings: string[]; skipped: PlanEntry[]}> {
  const concurrency = opts.concurrency ?? DEFAULT_CONCURRENCY;
  const reporter = opts.reporter ?? silentReporter;
  const abortController = new AbortController();
  const http = limitConcurrency(unlimitedHttp, concurrency, abortController.signal);
  let abortError: Error | undefined;
  const failures = new Map<ApplyTask, string>();
  const warnings = new Set<string>();
  const skipped: PlanEntry[] = [];

  const rethrow = (_label: string, e: unknown) => {
    throw e;
  };

  const settle = (mod: ResourceModule) => (task: ApplyTask) => ({
    slug: task.slug,
    run: () =>
      task.run().then(
        () => {
          failures.delete(task);
        },
        (e: unknown) => {
          if (abortError) throw abortError;
          if (isSkippable(mod, e)) {
            failures.delete(task);
            skipped.push(task.entry);
            const warning = skipWarning(mod, e, task.slug);
            if (!warnings.has(warning)) reporter.warn(warning);
            warnings.add(warning);
            return;
          }
          const full = `${task.label}: ${task.slug}: ${formatError(e)}`;
          if (opts.abortOnError) {
            abortError = new Error(full);
            abortController.abort(abortError);
            throw abortError;
          }
          failures.set(task, full);
        }
      )
  });

  const runLayers = async (mod: ResourceModule, tasks: ApplyTask[], label: string) => {
    for (const layer of layerByDependencies(tasks)) {
      await runAllAtOnce(layer.map(settle(mod)), label, rethrow, reporter);
    }
  };

  for (const mp of plan.modules) {
    const {module: mod, creates, updates, deletes} = mp;

    await runLayers(
      mod,
      deletes.map(e => ({
        entry: e,
        label: `Deleting ${mod.displayName}`,
        slug: e.slug,
        run: () => mod.delete(http, e.remote!.id),
        dependsOn: []
      })),
      `Deleting ${mod.displayName}`
    );

    const writes = linkDependencies(mod, [
      ...updates.map(entry => ({
        entry,
        label: `Updating ${mod.displayName}`,
        run: () => mod.update(http, entry.local!, entry.remote!.id)
      })),
      ...creates.map(entry => ({
        entry,
        label: `Creating ${mod.displayName}`,
        run: () => mod.create(http, entry.local!)
      }))
    ]);
    await runLayers(mod, writes, `Applying ${mod.displayName}`);

    let retrying = writes.filter(task => failures.has(task));
    while (!opts.abortOnError && retrying.length) {
      await runLayers(mod, retrying, `Retrying ${mod.displayName}`);
      const stillFailing = retrying.filter(task => failures.has(task));
      const madeProgress = stillFailing.length < retrying.length;
      retrying = madeProgress ? stillFailing : [];
    }
  }

  const errors = [...failures.values()];
  for (const error of errors) reporter.warn(error);
  return {errors, warnings: [...warnings], skipped};
}

function linkDependencies(
  mod: ResourceModule,
  entries: Array<{entry: PlanEntry; label: string; run: () => Promise<void>}>
): ApplyTask[] {
  const tasks: ApplyTask[] = entries.map(({entry, label, run}) => ({
    entry,
    label,
    slug: entry.slug,
    run,
    dependsOn: []
  }));
  if (!mod.dependenciesOf) return tasks;

  const taskByReference = new Map<string, ApplyTask>();
  entries.forEach(({entry}, i) => {
    taskByReference.set(entry.slug, tasks[i]);
    const id = mod.extractLocalId?.(entry.local!.data);
    if (id) taskByReference.set(id, tasks[i]);
  });

  entries.forEach(({entry}, i) => {
    const dependencies = mod.dependenciesOf!(entry.local!).map(ref => taskByReference.get(ref));
    tasks[i].dependsOn = [...new Set(dependencies)].filter(
      (task): task is ApplyTask => !!task && task !== tasks[i]
    );
  });
  return tasks;
}

function layerByDependencies(tasks: ApplyTask[]): ApplyTask[][] {
  const pending = new Set(tasks);
  const layers: ApplyTask[][] = [];
  while (pending.size) {
    const ready = [...pending].filter(task => task.dependsOn.every(dep => !pending.has(dep)));
    const layer = ready.length ? ready : [...pending];
    layer.forEach(task => pending.delete(task));
    layers.push(layer);
  }
  return layers;
}

// ─── Fetch: write remote resources to disk ────────────────────────────────────

export interface FetchOptions {
  clean?: boolean;
  concurrency?: number;
  abortOnError?: boolean;
  reporter?: SyncReporter;
}

export async function fetchToDisk(
  plan: Plan,
  http: SyncHttpClient,
  rootDir: string,
  opts: FetchOptions = {}
): Promise<{written: number; deleted: number; errors: string[]}> {
  const concurrency = opts.concurrency ?? DEFAULT_CONCURRENCY;
  const reporter = opts.reporter ?? silentReporter;
  const errors: string[] = [];
  let written = 0;
  let deleted = 0;

  const handleErr = (label: string, e: unknown) => {
    const msg = formatError(e);
    const full = `${label}: ${msg}`;
    if (opts.abortOnError) throw new Error(full);
    reporter.warn(full);
    errors.push(full);
  };

  for (const mp of plan.modules) {
    const {module: mod, updates, deletes, creates} = mp;

    // plan.deletes = remote-only (new local files); plan.updates = changed (overwrite)
    const toWrite = [...deletes, ...updates];
    if (toWrite.length) {
      await runConcurrently(
        toWrite.map(e => ({
          slug: e.slug,
          run: async () => {
            await mod.writeLocal(rootDir, e.remote!);
            written++;
          }
        })),
        concurrency,
        `Writing ${mod.displayName}`,
        handleErr,
        reporter
      );
    }

    // plan.creates = local-only (stale) → delete from disk when --clean
    if (opts.clean && creates.length) {
      await runConcurrently(
        creates.map(e => ({
          slug: e.slug,
          run: async () => {
            await mod.deleteLocal(rootDir, e.slug);
            deleted++;
          }
        })),
        concurrency,
        `Deleting ${mod.displayName}`,
        handleErr,
        reporter
      );
    }
  }

  return {written, deleted, errors};
}

// ─── Shared helpers ──────────────────────────────────────────────────────────

/**
 * Compute diffed field names between two plain objects,
 * excluding ignoredFields from comparison and ignoring the item order of unorderedPaths arrays.
 */
export function diffObjectFields(
  rawLocal: Record<string, unknown>,
  rawRemote: Record<string, unknown>,
  ignoredFields: string[],
  unorderedPaths: string[] = []
): string[] {
  const local = sortUnorderedArrays(rawLocal, unorderedPaths);
  const remote = sortUnorderedArrays(rawRemote, unorderedPaths);
  const allKeys = new Set([...Object.keys(local), ...Object.keys(remote)]);
  const changed: string[] = [];
  for (const key of allKeys) {
    if (ignoredFields.includes(key)) continue;
    if (!isEqual(local[key], remote[key])) {
      changed.push(key);
    }
  }
  return changed;
}

/**
 * Diff two schema-typed objects, casting away explicit types so modules do not need
 * to repeat `local as Record<string, unknown>` on every call.
 * Shared by the simple schema modules (bucket, env-var, policy, secret).
 */
export function diffSchemaFields<T extends object>(
  local: T,
  remote: T,
  ignoredFields: string[],
  unorderedPaths: string[] = []
): string[] {
  return diffObjectFields(
    local as Record<string, unknown>,
    remote as Record<string, unknown>,
    ignoredFields,
    unorderedPaths
  );
}

export function stringifyForDiff(data: unknown): string {
  return yaml.stringify(data, {sortMapEntries: true});
}

/**
 * Build a unified diff string between two text representations.
 */
export function buildUnifiedDiff(oldContent: string, newContent: string, filename: string): string {
  return createTwoFilesPatch(`remote/${filename}`, `local/${filename}`, oldContent, newContent);
}

/**
 * Render a unified diff for a single-schema resource's `renderDetail` implementation.
 * Shared by the simple schema modules (bucket, env-var, policy, secret).
 */
export function renderSchemaDetail(
  localData: object,
  remoteData: object,
  ignoredFields: string[],
  unorderedPaths: string[] = []
): Record<string, string> {
  const localYaml = stringifyForDiff(
    sortUnorderedArrays(omit(localData, ignoredFields), unorderedPaths)
  );
  const remoteYaml = stringifyForDiff(
    sortUnorderedArrays(omit(remoteData, ignoredFields), unorderedPaths)
  );
  return {schema: buildUnifiedDiff(remoteYaml, localYaml, "schema.yaml")};
}

function runAllAtOnce(
  tasks: Array<{slug: string; run: () => Promise<void>}>,
  label: string,
  onError: (label: string, e: unknown) => void,
  reporter: SyncReporter
): Promise<void> {
  return runConcurrently(tasks, tasks.length, label, onError, reporter);
}

async function runConcurrently(
  tasks: Array<{slug: string; run: () => Promise<void>}>,
  concurrency: number,
  label: string,
  onError: (label: string, e: unknown) => void,
  reporter: SyncReporter
): Promise<void> {
  if (!tasks.length) return;

  const total = tasks.length;
  let done = 0;

  // Drive progress through the injected reporter so errors thrown by onError
  // (abortOnError path) propagate to the caller's try/catch. The CLI reporter
  // renders this with ora; the silent default does nothing.
  const progress = reporter.progress(label, total);
  try {
    await mapWithConcurrency(tasks, concurrency, task =>
      task
        .run()
        .catch((e: unknown) => onError(`${label}: ${task.slug}`, e))
        .finally(() => {
          done++;
          progress.update(task.slug, done, total);
        })
    );
    progress.succeed();
  } catch (e) {
    progress.fail();
    throw e;
  }
}

function formatError(e: unknown): string {
  if (e && typeof e === "object") {
    const err = e as any;
    return err.message ?? err.data?.message ?? JSON.stringify(e);
  }
  return String(e);
}
