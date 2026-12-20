import path from "path";
import fs from "fs";
import yaml from "yaml";
import isEqual from "lodash/isEqual.js";
import semver from "semver";
import {bold, cyan, green, red, yellow} from "colorette";
import {SyncHttpClient} from "../http";
import {buildUnifiedDiff, diffObjectFields, stringifyForDiff} from "../planner";
import {
  ensureDir,
  omit,
  readSourceYaml,
  removeDir,
  sanitizeSlug,
  unwrapList,
  writeText,
  writeYaml
} from "../fs-utils";
import {diskSource, ResourceSource} from "../source";
import {sortUnorderedArrays} from "../unordered";
import {DevEventContext, LocalResource, RemoteResource, ResourceModule} from "../types";
import {KEY_FIELDS, recordKey} from "../record-key";

interface FunctionSchema {
  name: string;
  language?: string;
  timeout?: number;
  triggers?: Record<string, unknown>;
  [key: string]: unknown;
}

interface RemoteDependency {
  name: string;
  version: string;
}

/** Full local representation including code and deps */
export interface FunctionData {
  schema: FunctionSchema;
  /** Source code string */
  index: string;
  /** Map of dep name → version string (e.g. "@scope/pkg": "^1.0.0") */
  dependencies: Record<string, string>;
}

const LOCAL_FUNCTION_PREFIX = "@spica-fn/";

interface BuildDiagnostic {
  code: number;
  text: string;
  start: {line: number; column: number};
}

const createdIds = new WeakMap<object, string>();

function isBuildDiagnostic(value: unknown): value is BuildDiagnostic {
  const candidate = value as BuildDiagnostic | null;
  return (
    typeof candidate?.code == "number" &&
    typeof candidate.text == "string" &&
    typeof candidate.start?.line == "number"
  );
}

function buildDiagnosticsOf(error: unknown): BuildDiagnostic[] {
  const failure = error as {
    status?: number;
    message?: string;
    response?: {status?: number; data?: unknown};
  };
  if ((failure?.status ?? failure?.response?.status) != 422) return [];
  let body: unknown = failure.response?.data;
  if (body === undefined) {
    try {
      body = JSON.parse(failure.message ?? "");
    } catch {
      return [];
    }
  }
  return Array.isArray(body) ? body.filter(isBuildDiagnostic) : [];
}

function describeBuildFailure(error: unknown, indexFile: string): Error {
  const diagnostics = buildDiagnosticsOf(error);
  if (!diagnostics.length) return error as Error;
  const lines = diagnostics.map(
    d => `${indexFile}(${d.start.line},${d.start.column}): TS${d.code}: ${d.text}`
  );
  return new Error(`The build was rejected:\n${lines.join("\n")}`);
}

const SCHEMA_IGNORED = [...KEY_FIELDS, "env_vars", "secrets", "order"];
const SCHEMA_UNORDERED = ["triggers.*.options.authenticate"];

function indexFilename(language?: string): string {
  return language === "typescript" ? "index.ts" : "index.mjs";
}

/** Extract an id string from either a plain string or a resolved object that carries its key. */
function extractId(v: unknown): string {
  const key = recordKey(v);
  return key === undefined ? String(v) : String(key);
}

function byCodeUnit(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

/**
 * Normalize env_vars / secrets fields to sorted arrays of plain ID strings. The API
 * returns them in no stable order, and the order carries no meaning.
 */
function normalizeSchema(schema: FunctionSchema): FunctionSchema {
  const normalized: FunctionSchema = {...schema};
  if (Array.isArray(schema.env_vars)) {
    normalized.env_vars = (schema.env_vars as unknown[]).map(extractId).sort(byCodeUnit);
  }
  if (Array.isArray(schema.secrets)) {
    normalized.secrets = (schema.secrets as unknown[]).map(extractId).sort(byCodeUnit);
  }
  return normalized;
}

function isNotFoundError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const c = error as {
    status?: number;
    statusCode?: number;
    response?: {status?: number; statusCode?: number};
  };
  return (
    c.status === 404 ||
    c.statusCode === 404 ||
    c.response?.status === 404 ||
    c.response?.statusCode === 404
  );
}

/**
 * Whether the dependency the instance reports matches the one in the project files.
 *
 * npm rewrites an exact or caret spec to a caret on the version it installed (`1.16.0` →
 * `^1.16.0`, `^1.11.13` → `^1.11.23`), so only then does the reported spec reveal the installed
 * version, and it matches while that version satisfies the files. Any other spec (`~1.16.0`,
 * `1.16.x`, ranges) is recorded as written and says nothing about the installed version, so it
 * compares as text and any change to it reinstalls.
 */
function dependencySatisfied(localSpec: string, remoteSpec: string | undefined): boolean {
  if (remoteSpec === undefined) return false;
  if (localSpec === remoteSpec) return true;
  const installed = remoteSpec.startsWith("^") ? semver.valid(remoteSpec.slice(1)) : null;
  const rewrittenByNpm =
    !!semver.valid(localSpec) || (localSpec.startsWith("^") && !!semver.validRange(localSpec));
  return !!installed && rewrittenByNpm && semver.satisfies(installed, localSpec);
}

function dependenciesMatch(local: Record<string, string>, remote: Record<string, string>): boolean {
  const names = new Set([...Object.keys(local), ...Object.keys(remote)]);
  return [...names].every(name => name in local && dependencySatisfied(local[name], remote[name]));
}

const emptyIfMissing =
  <T>(empty: T) =>
  (error: unknown): T => {
    if (isNotFoundError(error)) return empty;
    throw error;
  };

// ─── Extended interface with granular read/write operations ──────────────────

export interface FunctionModule extends ResourceModule<FunctionData> {
  // ── Granular reads (sync) ──────────────────────────────────────────────────
  readSchema(rootDir: string, slug: string, source?: ResourceSource): FunctionSchema | null;
  readIndex(rootDir: string, slug: string, language?: string, source?: ResourceSource): string;
  readDependencies(rootDir: string, slug: string, source?: ResourceSource): Record<string, string>;
  // ── Granular writes (async) ────────────────────────────────────────────────
  /** POST schema → returns the new remote key, or undefined on failure. */
  createSchema(http: SyncHttpClient, schema: FunctionSchema): Promise<string | undefined>;
  /** PUT schema + sync env_vars/secrets. */
  updateSchema(http: SyncHttpClient, remoteId: string, schema: FunctionSchema): Promise<void>;
  /** POST the index file content. */
  uploadIndex(
    http: SyncHttpClient,
    remoteId: string,
    index: string,
    language?: string
  ): Promise<void>;
  /** Delta-sync dependencies (add new / remove missing). */
  uploadDependencies(
    http: SyncHttpClient,
    remoteId: string,
    deps: Record<string, string>
  ): Promise<void>;
}

export const functionModule: FunctionModule = {
  name: "function",
  displayName: "Function",
  identityField: "name",
  ignoredFields: SCHEMA_IGNORED,
  unorderedPaths: SCHEMA_UNORDERED,

  readSchema(rootDir, slug, source = diskSource) {
    return readSourceYaml<FunctionSchema>(
      source,
      path.join(rootDir, "function", slug, "schema.yaml")
    );
  },

  readIndex(rootDir, slug, language, source = diskSource) {
    return source.readText(path.join(rootDir, "function", slug, indexFilename(language))) ?? "";
  },

  readDependencies(rootDir, slug, source = diskSource) {
    const pkgText = source.readText(path.join(rootDir, "function", slug, "package.json"));
    if (!pkgText) return {};
    try {
      return JSON.parse(pkgText).dependencies ?? {};
    } catch {
      return {};
    }
  },

  async readLocal(rootDir, source = diskSource) {
    const dir = path.join(rootDir, "function");
    const slugs = source.listFolders(dir);
    const results: LocalResource<FunctionData>[] = [];

    for (const slug of slugs) {
      const schema = this.readSchema(rootDir, slug, source);
      if (!schema) continue;
      const index = this.readIndex(rootDir, slug, schema.language, source);
      const dependencies = this.readDependencies(rootDir, slug, source);
      results.push({slug, data: {schema, index, dependencies}});
    }
    return results;
  },

  async readRemote(http) {
    const res = await http.get<FunctionSchema[] | {data: FunctionSchema[]}>("function");
    const fns = unwrapList(res);

    return Promise.all(
      fns.map(async fn => {
        const id = recordKey(fn)!;

        const [indexRes, depsRes] = await Promise.all([
          http.get<{index: string}>(`function/${id}/index`).catch(emptyIfMissing({index: ""})),
          http
            .get<RemoteDependency[]>(`function/${id}/dependencies`)
            .catch(emptyIfMissing<RemoteDependency[]>([]))
        ]).catch(error => {
          throw new Error(`Could not read function "${fn.name}": ${error?.message ?? error}`);
        });

        const dependencies: Record<string, string> = {};
        for (const dep of depsRes) {
          dependencies[dep.name] = dep.version;
        }

        return {
          slug: sanitizeSlug(fn.name),
          id,
          data: {
            schema: normalizeSchema(fn),
            index: indexRes.index ?? "",
            dependencies
          }
        };
      })
    );
  },

  async create(http, local) {
    const id = createdIds.get(local) ?? (await this.createSchema(http, local.data.schema));
    if (!id) return;
    createdIds.set(local, id);
    await this.uploadDependencies(http, id, local.data.dependencies);
    await this.uploadIndex(http, id, local.data.index, local.data.schema.language);
  },

  dependenciesOf(local) {
    return Object.keys(local.data.dependencies)
      .filter(name => name.startsWith(LOCAL_FUNCTION_PREFIX))
      .map(name => name.slice(LOCAL_FUNCTION_PREFIX.length));
  },

  async createSchema(http, schema) {
    const created = await http.post<FunctionSchema>(
      "function",
      omit(schema, ["env_vars", "secrets"])
    );
    const id = recordKey(created) ?? recordKey(schema);
    if (!id) return undefined;
    const envVarIds: string[] = (schema.env_vars as string[] | undefined) ?? [];
    await Promise.all(envVarIds.map(evId => http.put(`function/${id}/env-var/${evId}`, {})));
    const secretIds: string[] = (schema.secrets as string[] | undefined) ?? [];
    await Promise.all(secretIds.map(sId => http.put(`function/${id}/secret/${sId}`, {})));
    return id;
  },

  async update(http, local, remoteId) {
    await this.updateSchema(http, remoteId, local.data.schema);
    await this.uploadDependencies(http, remoteId, local.data.dependencies);
    await this.uploadIndex(http, remoteId, local.data.index, local.data.schema.language);
  },

  async updateSchema(http, remoteId, schema) {
    await http.put(`function/${remoteId}`, omit(schema, ["env_vars", "secrets"]));

    const localEnvVarIds = new Set<string>((schema.env_vars as string[] | undefined) ?? []);
    const currentFn = await http
      .get<FunctionSchema>(`function/${remoteId}`)
      .then(normalizeSchema)
      .catch(() => ({}) as FunctionSchema);
    const remoteEnvVarIds = new Set<string>((currentFn.env_vars as string[] | undefined) ?? []);
    await Promise.all([
      ...[...localEnvVarIds]
        .filter(id => !remoteEnvVarIds.has(id))
        .map(id => http.put(`function/${remoteId}/env-var/${id}`, {})),
      ...[...remoteEnvVarIds]
        .filter(id => !localEnvVarIds.has(id))
        .map(id => http.delete(`function/${remoteId}/env-var/${id}`))
    ]);

    const localSecretIds = new Set<string>((schema.secrets as string[] | undefined) ?? []);
    const remoteSecretIds = new Set<string>((currentFn.secrets as string[] | undefined) ?? []);
    await Promise.all([
      ...[...localSecretIds]
        .filter(id => !remoteSecretIds.has(id))
        .map(id => http.put(`function/${remoteId}/secret/${id}`, {})),
      ...[...remoteSecretIds]
        .filter(id => !localSecretIds.has(id))
        .map(id => http.delete(`function/${remoteId}/secret/${id}`))
    ]);
  },

  async uploadIndex(http, remoteId, index, language) {
    await http
      .post(`function/${remoteId}/index`, {index})
      .catch(error => Promise.reject(describeBuildFailure(error, indexFilename(language))));
  },

  async uploadDependencies(http, remoteId, localDeps) {
    const currentDeps = await http
      .get<RemoteDependency[]>(`function/${remoteId}/dependencies`)
      .catch(() => [] as RemoteDependency[]);

    const currentByName = new Map(currentDeps.map(d => [d.name, d.version]));

    const toDelete = currentDeps.filter(d => !(d.name in localDeps));
    await Promise.all(
      toDelete.map(d =>
        http.delete(`function/${remoteId}/dependencies/${d.name}`).catch(error => {
          if (isNotFoundError(error)) return;
          throw error;
        })
      )
    );

    const toAdd = Object.entries(localDeps)
      .filter(([n, v]) => !dependencySatisfied(v, currentByName.get(n)))
      .map(([n, v]) => `${n}@${v}`);

    if (toAdd.length) {
      await http.post(`function/${remoteId}/dependencies`, {name: toAdd});
    }
  },

  async delete(http, remoteId) {
    await http.delete(`function/${remoteId}`);
  },

  async writeLocal(rootDir, remote) {
    const fnDir = path.join(rootDir, "function", remote.slug);
    ensureDir(fnDir);

    writeYaml(path.join(fnDir, "schema.yaml"), remote.data.schema);

    const indexFile = indexFilename(remote.data.schema.language);
    writeText(path.join(fnDir, indexFile), remote.data.index);

    const pkg = {
      name: remote.slug,
      version: "0.0.1",
      dependencies: remote.data.dependencies
    };
    writeText(path.join(fnDir, "package.json"), JSON.stringify(pkg, null, 2));
  },

  async deleteLocal(rootDir, slug) {
    removeDir(path.join(rootDir, "function", slug));
  },

  diffFields(local, remote) {
    const changed: string[] = [];

    const schemaChanged = diffObjectFields(
      local.schema as Record<string, unknown>,
      remote.schema as Record<string, unknown>,
      SCHEMA_IGNORED,
      SCHEMA_UNORDERED
    );
    if (schemaChanged.length) changed.push("schema");

    if (local.index !== remote.index) changed.push("index");

    if (!dependenciesMatch(local.dependencies, remote.dependencies)) changed.push("dependencies");

    const localEnvVars: string[] = (local.schema.env_vars as string[] | undefined) ?? [];
    const remoteEnvVars: string[] = (remote.schema.env_vars as string[] | undefined) ?? [];
    if (!isEqual(new Set(localEnvVars), new Set(remoteEnvVars))) changed.push("env_vars");

    const localSecrets: string[] = (local.schema.secrets as string[] | undefined) ?? [];
    const remoteSecrets: string[] = (remote.schema.secrets as string[] | undefined) ?? [];
    if (!isEqual(new Set(localSecrets), new Set(remoteSecrets))) changed.push("secrets");

    return changed;
  },

  renderDetail(local, remote) {
    const result: Record<string, string> = {};

    const localSchemaYaml = stringifyForDiff(
      sortUnorderedArrays(omit(local.data.schema, SCHEMA_IGNORED), SCHEMA_UNORDERED)
    );
    const remoteSchemaYaml = stringifyForDiff(
      sortUnorderedArrays(omit(remote.data.schema, SCHEMA_IGNORED), SCHEMA_UNORDERED)
    );
    if (localSchemaYaml !== remoteSchemaYaml) {
      result["schema"] = buildUnifiedDiff(remoteSchemaYaml, localSchemaYaml, "schema.yaml");
    }

    if (local.data.index !== remote.data.index) {
      result["index"] = buildUnifiedDiff(
        remote.data.index,
        local.data.index,
        indexFilename(local.data.schema.language)
      );
    }

    const sortKeys = (obj: Record<string, string>) =>
      Object.fromEntries(Object.entries(obj).sort(([a], [b]) => a.localeCompare(b)));
    if (!dependenciesMatch(local.data.dependencies, remote.data.dependencies)) {
      const localDepsYaml = yaml.stringify(sortKeys(local.data.dependencies));
      const remoteDepsYaml = yaml.stringify(sortKeys(remote.data.dependencies));
      result["dependencies"] = buildUnifiedDiff(remoteDepsYaml, localDepsYaml, "package.json");
    }

    return result;
  },

  summaryLine(resource) {
    const triggerCount = Object.keys(resource.data.schema.triggers ?? {}).length;
    return `${triggerCount} trigger${triggerCount !== 1 ? "s" : ""}`;
  },

  extractLocalId(data) {
    return recordKey(data.schema);
  },

  watchedFiles: ["schema.yaml", "index.ts", "index.mjs", "index.js", "package.json"],

  async devHandleEvent(ctx: DevEventContext) {
    // `this` is the module object — enables test mocks to override granular methods
    const self = this as FunctionModule;
    const {
      type,
      slug,
      file,
      http,
      rootDir,
      warn,
      spin,
      refreshState,
      getRemoteId,
      setRemoteId,
      clearRemoteId,
      schedulePendingDelete,
      consumePendingDeleteByRemoteId
    } = ctx;

    const isIndexFile = (f: string) => f === "index.ts" || f === "index.mjs" || f === "index.js";
    const isPackageFile = (f: string) => f === "package.json";

    function fnLabel(symbol: string, forSlug: string, sub?: string): string {
      const parts = [symbol, bold(self.displayName), bold(forSlug)];
      if (sub) parts.push(yellow(`[${sub}]`));
      return parts.join("  ");
    }

    async function waitForRemoteId(): Promise<string | undefined> {
      for (let attempt = 0; attempt < 10; attempt++) {
        const id = getRemoteId(slug);
        if (id) return id;
        await ctx.sleep(200);
      }
      return getRemoteId(slug);
    }

    async function onSchemaAdd(): Promise<void> {
      const schema = self.readSchema(rootDir, slug);
      if (!schema) return;

      // Rename detection: the key matches a pending delete → it's a rename, not a create
      const newLocalId = recordKey(schema);
      if (newLocalId) {
        const pending = consumePendingDeleteByRemoteId(newLocalId);
        if (pending) {
          clearRemoteId(pending.slug);
          setRemoteId(slug, pending.remoteId);
          const renameLabel = `${yellow("~")}  ${bold(self.displayName)}  ${bold(pending.slug)} ${cyan("→")} ${bold(slug)}`;
          await spin(renameLabel, "updated (rename)", () =>
            self.updateSchema(http, pending.remoteId, schema)
          );
          return;
        }
      }

      const remoteId = getRemoteId(slug);
      if (remoteId) {
        // Already tracked remotely — re-add is a schema update
        await spin(fnLabel(yellow("~"), slug, "schema"), "updated", () =>
          self.updateSchema(http, remoteId, schema)
        );
      } else {
        // Brand new function — create schema only; index and deps arrive via their own add events
        await spin(fnLabel(green("+"), slug), "created", async () => {
          const newRemoteId = await self.createSchema(http, schema);
          if (!newRemoteId) return;
          await refreshState();
        });
      }
    }

    // ── Dispatch ────────────────────────────────────────────────────────────
    // Each file type owns its own event handling:
    //   schema.yaml  add/change/unlink → schema lifecycle (create / update / schedule-delete)
    //   index.*      add/change        → uploadIndex only
    //   package.json add/change        → uploadDependencies only
    //   code unlink                    → warn only (delete schema.yaml to remove remotely)
    // For "add" events on code files, waitForRemoteId handles the race where
    // index/package arrive before schema.yaml has been processed.

    const isSchema = file === "schema.yaml";

    if (type === "add" && isSchema) {
      await onSchemaAdd();
    } else if (type === "change" && isSchema) {
      const id = getRemoteId(slug);
      if (id) {
        const schema = self.readSchema(rootDir, slug);
        if (schema) {
          await spin(fnLabel(yellow("~"), slug, "schema"), "updated", () =>
            self.updateSchema(http, id, schema)
          );
        }
      }
    } else if (type !== "unlink" && isIndexFile(file)) {
      const id = getRemoteId(slug) ?? (type === "add" ? await waitForRemoteId() : undefined);
      if (id) {
        const schema = self.readSchema(rootDir, slug);
        const index = self.readIndex(rootDir, slug, schema?.language);
        await spin(fnLabel(yellow("~"), slug, "index"), "updated", () =>
          self.uploadIndex(http, id, index, schema?.language)
        );
      }
    } else if (type !== "unlink" && isPackageFile(file)) {
      const id = getRemoteId(slug) ?? (type === "add" ? await waitForRemoteId() : undefined);
      if (id) {
        const deps = self.readDependencies(rootDir, slug);
        await spin(fnLabel(yellow("~"), slug, "deps"), "updated", () =>
          self.uploadDependencies(http, id, deps)
        );
      }
    } else if (type === "unlink" && isSchema) {
      const id = getRemoteId(slug);
      if (id) schedulePendingDelete(slug, id);
    } else if (type === "unlink" && (isIndexFile(file) || isPackageFile(file))) {
      // Silently ignore — could be a rename; the corresponding "add" will re-upload.
      // Deleting only schema.yaml removes the remote function.
    }
  }
};
