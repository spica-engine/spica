import {diffSchemaFields, renderSchemaDetail} from "../planner";
import {
  deleteLocalSchema,
  readLocalSchemas,
  sanitizeSlug,
  unwrapList,
  writeLocalSchema
} from "../fs-utils";
import {LocalResource, ResourceModule} from "../types";
import {SyncHttpClient} from "../http";

type ConfigOptions = Record<string, unknown>;

interface Config {
  module: string;
  options?: ConfigOptions;
}

// Password reset and passwordless login take the first entry of a provider, so their order matters.
const UNORDERED_PATHS = ["providerVerificationConfig"];

async function replace(http: SyncHttpClient, local: LocalResource<ConfigOptions>) {
  await http.put(`config/${local.slug}`, local.data);
}

export const configModule: ResourceModule<ConfigOptions> = {
  name: "config",
  displayName: "Configuration",
  identityField: "module",
  ignoredFields: [],
  unorderedPaths: UNORDERED_PATHS,
  unmanagedWhenAbsent: true,
  skipWhenForbidden: true,

  readLocal(rootDir, source) {
    return readLocalSchemas<ConfigOptions>(rootDir, "config", source);
  },

  async readRemote(http) {
    const res = await http.get<Config[] | {data: Config[]}>("config");
    return unwrapList(res).map(config => ({
      slug: sanitizeSlug(config.module),
      id: config.module,
      data: config.options ?? {}
    }));
  },

  create: replace,

  update: replace,

  async delete() {
    throw new Error("Configuration can't be deleted.");
  },

  async writeLocal(rootDir, remote) {
    writeLocalSchema(rootDir, "config", remote);
  },

  async deleteLocal(rootDir, slug) {
    deleteLocalSchema(rootDir, "config", slug);
  },

  diffFields(local, remote) {
    return diffSchemaFields(local, remote, [], UNORDERED_PATHS);
  },

  renderDetail(local, remote) {
    return renderSchemaDetail(local.data, remote.data, [], UNORDERED_PATHS);
  },

  summaryLine(resource) {
    return `settings: ${Object.keys(resource.data).join(", ") || "none"}`;
  }
};
