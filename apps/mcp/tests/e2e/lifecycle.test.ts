import {describe, it, expect, beforeAll, afterAll} from "vitest";
import {writeFileSync} from "fs";
import {McpServer} from "@modelcontextprotocol/sdk/server/mcp.js";
import {Client} from "@modelcontextprotocol/sdk/client/index.js";
import {InMemoryTransport} from "@modelcontextprotocol/sdk/inMemory.js";
import {SpicaClient} from "../../src/client.js";
import {createKeys, detectEngine, type Keys} from "../../src/engine.js";
import {registerAuthTools} from "../../src/tools/auth.js";
import {registerDatabaseTools} from "../../src/tools/database.js";
import {registerDevelopmentTools} from "../../src/tools/development.js";
import {registerDebugTools} from "../../src/tools/debug.js";
import {registerAuditingTools} from "../../src/tools/auditing.js";
import {registerStorageTools} from "../../src/tools/storage.js";
import {buildTriggerSchemas, type FunctionInformation} from "../../src/schemas/triggers.js";

const SPICA_URL = process.env.SPICA_URL;
const SPICA_APIKEY = process.env.SPICA_APIKEY;

const shouldRun = Boolean(SPICA_URL && SPICA_APIKEY);

// Ordered list of API paths to DELETE in afterAll (reversed for dependency order)
const toDelete: string[] = [];

describe.skipIf(!shouldRun)("Spica E2E lifecycle (MCP tool calls)", () => {
  let mcpClient: Client;
  let spicaClient: SpicaClient;
  let keys: Keys;
  let dataKey: string;
  const idOf = (r: unknown) => keys.idOf(r) as string;

  // Shared IDs populated during the run
  let bucketId: string;
  let docId: string;
  let storageId: string;
  let policyId: string;
  let apikeyId: string;
  let envVarId: string;
  let secretId: string;
  let functionId: string;
  let identityId: string;
  let exportedFilePath: string;

  const bucketProperties = () => ({
    name: {type: "string", title: "Name"},
    value: {type: "number", title: "Value"},
    ...(keys.engine === "postgresql"
      ? {id: {type: "uuid", title: "Id", options: {generated: true}}}
      : {})
  });

  // Call a tool by name, parse JSON from content[0].text, throw on isError
  async function call(name: string, args: Record<string, unknown> = {}): Promise<unknown> {
    const result = await mcpClient.callTool({name, arguments: args});
    if (result.isError) {
      const msg =
        (result.content as Array<{type: string; text: string}>)[0]?.text ?? "Tool call failed";
      throw new Error(`Tool "${name}" failed: ${msg}`);
    }
    const first = (result.content as Array<{type: string; text: string}>)[0];
    try {
      return JSON.parse(first.text);
    } catch {
      return first.text;
    }
  }

  beforeAll(async () => {
    spicaClient = new SpicaClient(SPICA_URL!, SPICA_APIKEY!);

    const functionInfo = (await spicaClient.get("/function/information")) as FunctionInformation;
    const triggerInfo = buildTriggerSchemas(functionInfo);
    keys = createKeys(await detectEngine(spicaClient), spicaClient);

    const server = new McpServer({name: "e2e-test-server", version: "1.0.0"});
    registerAuthTools(server, spicaClient, keys);
    registerDatabaseTools(server, spicaClient, keys);
    registerDevelopmentTools(server, spicaClient, triggerInfo, keys);
    registerDebugTools(server, spicaClient, keys);
    registerAuditingTools(server, spicaClient, keys);
    registerStorageTools(server, spicaClient, keys);

    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await server.connect(serverTransport);

    mcpClient = new Client({name: "e2e-test-client", version: "1.0.0"});
    await mcpClient.connect(clientTransport);
  }, 15000);

  // ── Connection ────────────────────────────────────────────────────────

  it("lists available MCP tools", async () => {
    const {tools} = await mcpClient.listTools();
    const names = tools.map(t => t.name);
    expect(names).toContain("list_buckets");
    expect(names).toContain("insert_function");
    expect(names).toContain("list_activities");
  });

  // ── Bucket ────────────────────────────────────────────────────────────

  it("list_buckets returns an array", async () => {
    const result = await call("list_buckets");
    expect(Array.isArray(result)).toBe(true);
  });

  it("insert_bucket creates a bucket", async () => {
    const result = (await call("insert_bucket", {
      title: "E2E Test Bucket",
      description: "Created by E2E tool call tests — safe to delete",
      primary: keys.engine === "postgresql" ? "id" : "name",
      acl: {read: "true==true", write: "true==true"},
      properties: bucketProperties()
    })) as Record<string, unknown>;
    expect(keys.idOf(result)).toBeDefined();
    bucketId = idOf(result);
    toDelete.push(`/bucket/${bucketId}`);
  });

  it("update_bucket replaces the bucket schema", async () => {
    const result = (await call("update_bucket", {
      [keys.systemKey]: bucketId,
      title: "E2E Test Bucket (updated)",
      description: "Updated by E2E tool call tests",
      primary: keys.engine === "postgresql" ? "id" : "name",
      acl: {read: "true==true", write: "true==true"},
      properties: bucketProperties()
    })) as {title: string};
    expect(result.title).toBe("E2E Test Bucket (updated)");
  });

  it("list_bucket_data returns empty array for new bucket", async () => {
    const result = (await call("list_bucket_data", {bucketId})) as unknown[];
    expect(Array.isArray(result)).toBe(true);
    expect(result).toHaveLength(0);
  });

  it("save_bucket_data inserts a document", async () => {
    const result = (await call("save_bucket_data", {
      bucketId,
      document: {name: "e2e-doc", value: 42}
    })) as Record<string, unknown>;
    dataKey = await keys.bucketDataKey(bucketId);
    expect(result[dataKey]).toBeDefined();
    docId = String(result[dataKey]);
  });

  it("list_bucket_data returns the inserted document", async () => {
    const result = (await call("list_bucket_data", {bucketId})) as Array<{
      name: string;
      value: number;
    }>;
    expect(Array.isArray(result)).toBe(true);
    expect(result[0].name).toBe("e2e-doc");
    expect(result[0].value).toBe(42);
  });

  it("save_bucket_data updates an existing document via its data key", async () => {
    const result = (await call("save_bucket_data", {
      bucketId,
      document: {[dataKey]: docId, name: "e2e-doc-updated", value: 99}
    })) as {name: string};
    expect(result.name).toBe("e2e-doc-updated");
  });

  it("export_bucket_data writes a JSON file", async () => {
    const result = (await call("export_bucket_data", {
      bucketId,
      format: "json",
      directory: "/tmp",
      fileName: "e2e-export-test"
    })) as {filePath: string; totalDocuments: number};
    expect(result.totalDocuments).toBeGreaterThanOrEqual(1);
    expect(result.filePath).toMatch(/\.json$/);
    exportedFilePath = result.filePath;
  });

  it("import_bucket_data inserts documents from a file", async () => {
    const importFilePath = "/tmp/e2e-import-test.json";
    writeFileSync(importFilePath, JSON.stringify([{name: "e2e-imported", value: 77}]));
    const result = (await call("import_bucket_data", {
      bucketId,
      filePath: importFilePath
    })) as {totalProcessed: number; successCount: number};
    expect(result.totalProcessed).toBe(1);
    expect(result.successCount).toBe(1);
  });

  // ── Storage ───────────────────────────────────────────────────────────

  it("list_storage_objects returns a result", async () => {
    const result = await call("list_storage_objects");
    expect(result).toBeDefined();
  });

  it("insert_storage_object creates a file", async () => {
    const data = Buffer.from("hello e2e tool").toString("base64");
    const result = (await call("insert_storage_object", {
      name: "e2e-file.txt",
      content: {type: "text/plain", data}
    })) as Record<string, unknown>;
    expect(keys.idOf(result)).toBeDefined();
    storageId = idOf(result);
    toDelete.push(`/storage/${storageId}`);
  });

  it("update_storage_object replaces file content", async () => {
    const data = Buffer.from("hello e2e tool v2").toString("base64");
    const result = (await call("update_storage_object", {
      _id: storageId,
      name: "e2e-file.txt",
      content: {type: "text/plain", data}
    })) as Record<string, unknown>;
    expect(idOf(result)).toBe(storageId);
  });

  it("rename_storage_object changes the file name", async () => {
    const result = await call("rename_storage_object", {
      id: storageId,
      name: "e2e-renamed.txt"
    });
    expect(result).toBeDefined();
  });

  // ── Auth ──────────────────────────────────────────────────────────────

  it("list_policies returns policies", async () => {
    const result = await call("list_policies");
    expect(result).toBeDefined();
  });

  it("insert_policy creates a policy", async () => {
    const result = (await call("insert_policy", {
      name: "e2e-policy",
      description: "E2E tool test — safe to delete",
      statement: [
        {
          action: "bucket:index",
          module: "bucket",
          resource: {include: ["*"], exclude: []}
        }
      ]
    })) as Record<string, unknown>;
    expect(keys.idOf(result)).toBeDefined();
    policyId = idOf(result);
    toDelete.push(`/passport/policy/${policyId}`);
  });

  it("update_policy replaces the policy", async () => {
    const result = (await call("update_policy", {
      _id: policyId,
      name: "e2e-policy",
      description: "Updated by E2E",
      statement: [
        {
          action: "bucket:index",
          module: "bucket",
          resource: {include: ["*"], exclude: []}
        }
      ]
    })) as {description: string};
    expect(result.description).toBe("Updated by E2E");
  });

  it("list_apikeys returns an array", async () => {
    const result = (await call("list_apikeys")) as unknown[];
    expect(Array.isArray(result)).toBe(true);
  });

  it("insert_apikey creates an apikey", async () => {
    const result = (await call("insert_apikey", {
      name: "e2e-apikey",
      description: "E2E tool test — safe to delete",
      active: true
    })) as Record<string, unknown>;
    expect(keys.idOf(result)).toBeDefined();
    apikeyId = idOf(result);
    toDelete.push(`/passport/apikey/${apikeyId}`);
  });

  it("update_apikey modifies the apikey", async () => {
    const result = (await call("update_apikey", {
      _id: apikeyId,
      name: "e2e-apikey",
      description: "Updated by E2E",
      active: false
    })) as {active: boolean};
    expect(result.active).toBe(false);
  });

  it("list_identities returns identities", async () => {
    const result = await call("list_identities");
    expect(result).toBeDefined();
  });

  it("insert_identity creates an identity", async () => {
    const result = (await call("insert_identity", {
      identifier: "e2e-tool-identity",
      password: "E2eP@ssw0rd!"
    })) as Record<string, unknown>;
    expect(keys.idOf(result)).toBeDefined();
    identityId = idOf(result);
    toDelete.push(`/passport/identity/${identityId}`);
  });

  it("update_identity updates the identity", async () => {
    const result = (await call("update_identity", {
      _id: identityId,
      identifier: "e2e-tool-identity"
    })) as Record<string, unknown>;
    expect(idOf(result)).toBe(identityId);
  });

  it("list_users returns users", async () => {
    const result = await call("list_users");
    expect(result).toBeDefined();
  });

  // ── Development ───────────────────────────────────────────────────────

  it("list_env_vars returns an array", async () => {
    const result = (await call("list_env_vars")) as unknown[];
    expect(Array.isArray(result)).toBe(true);
  });

  it("insert_env_var creates an env var", async () => {
    const result = (await call("insert_env_var", {
      key: "E2E_TOOL_VAR",
      value: "hello"
    })) as Record<string, unknown>;
    expect(keys.idOf(result)).toBeDefined();
    envVarId = idOf(result);
    toDelete.push(`/env-var/${envVarId}`);
  });

  it("update_env_var updates the env var", async () => {
    const result = (await call("update_env_var", {
      _id: envVarId,
      key: "E2E_TOOL_VAR",
      value: "updated"
    })) as {value: string};
    expect(result.value).toBe("updated");
  });

  it("list_secrets returns an array", async () => {
    const result = (await call("list_secrets")) as unknown[];
    expect(Array.isArray(result)).toBe(true);
  });

  it("insert_secret creates a secret", async () => {
    const result = (await call("insert_secret", {
      key: "E2E_TOOL_SECRET",
      value: "s3cret"
    })) as Record<string, unknown>;
    expect(keys.idOf(result)).toBeDefined();
    secretId = idOf(result);
    toDelete.push(`/secret/${secretId}`);
  });

  it("update_secret updates the secret", async () => {
    const result = (await call("update_secret", {
      _id: secretId,
      key: "E2E_TOOL_SECRET",
      value: "s3cret-v2"
    })) as {key: string};
    expect(result.key).toBe("E2E_TOOL_SECRET");
  });

  it("list_functions returns an array", async () => {
    const result = (await call("list_functions")) as unknown[];
    expect(Array.isArray(result)).toBe(true);
  });

  it("insert_function creates a function", async () => {
    const result = (await call("insert_function", {
      name: "e2e-tool-function",
      description: "E2E tool test — safe to delete",
      language: "javascript",
      timeout: 10,
      triggers: {
        default: {
          type: "http",
          active: true,
          options: {
            method: "Get",
            path: "/e2e-tool-test",
            preflight: true,
            authenticate: [],
            authorize: false
          }
        }
      }
    })) as Record<string, unknown>;
    expect(keys.idOf(result)).toBeDefined();
    functionId = idOf(result);
    toDelete.push(`/function/${functionId}`);
  });

  it("save_function_index saves source code", async () => {
    const result = await call("save_function_index", {
      functionId,
      index: "export default async function(req, res) { res.send('e2e ok'); }"
    });
    expect(typeof result).toBe("string");
  });

  it("get_function_index retrieves the saved index", async () => {
    const result = await call("get_function_index", {functionId});
    expect(result).toBeDefined();
  });

  it("get_function_dependencies returns dependencies", async () => {
    const result = await call("get_function_dependencies", {functionId});
    expect(result).toBeDefined();
  });

  it("update_function replaces the function", async () => {
    const result = (await call("update_function", {
      _id: functionId,
      name: "e2e-tool-function",
      description: "Updated by E2E",
      language: "javascript",
      timeout: 15,
      triggers: {
        default: {
          type: "http",
          active: true,
          options: {
            method: "Get",
            path: "/e2e-tool-test",
            preflight: true,
            authenticate: [],
            authorize: false
          }
        }
      }
    })) as {timeout: number};
    expect(result.timeout).toBe(15);
  });

  it("save_function_dependencies installs npm packages", async () => {
    const result = await call("save_function_dependencies", {
      functionId,
      packages: ["ms"]
    });
    const msg = typeof result === "string" ? result : (result as {message: string}).message;
    expect(msg).toContain("ms");
  }, 60_000);

  // ── Auditing ──────────────────────────────────────────────────────────

  it("list_activities returns activity log", async () => {
    const result = await call("list_activities", {limit: 5});
    expect(result).toBeDefined();
  });

  // ── Debug ─────────────────────────────────────────────────────────────

  it("list_user_profile returns user profile data", async () => {
    const result = await call("list_user_profile", {limit: 1});
    expect(result).toBeDefined();
  });

  it("list_function_logs returns function logs", async () => {
    const result = await call("list_function_logs", {limit: 5});
    expect(result).toBeDefined();
  });

  it("list_bucket_data_profile returns profiled entries", async () => {
    const result = await call("list_bucket_data_profile", {
      bucketId,
      limit: 5
    });
    expect(result).toBeDefined();
  });

  // ── Cleanup ───────────────────────────────────────────────────────────

  afterAll(async () => {
    // Delete in reverse creation order to respect dependencies
    for (const path of [...toDelete].reverse()) {
      try {
        await spicaClient.delete(path);
      } catch {
        // Best-effort — test must not fail if a resource was already removed
      }
    }
  });
});
