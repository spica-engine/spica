import pg from "pg";
import {ResetModule} from "./interface";
import {expandModules, ResetContext} from "./reset";

const quote = (name: string) => pg.escapeIdentifier(name);

async function bucketTables(client: pg.Client): Promise<string[]> {
  const {rows} = await client.query(
    "SELECT tablename FROM pg_tables WHERE schemaname = current_schema() AND tablename ~ '^bucket_'"
  );
  const names: string[] = rows.map(row => row.tablename);
  return [
    ...names.filter(name => name.includes("__")),
    ...names.filter(name => !name.includes("__"))
  ];
}

async function clearBucketData(client: pg.Client) {
  for (const table of await bucketTables(client)) {
    await client.query(`DELETE FROM ${quote(table)}`);
  }
}

export const postgresResetHandlers: Record<
  Exclude<ResetModule, "all">,
  (client: pg.Client, ctx: ResetContext) => Promise<void>
> = {
  "bucket-data": clearBucketData,
  bucket: async client => {
    await clearBucketData(client);
    await client.query("DELETE FROM buckets");
    const tables = await bucketTables(client);
    if (tables.length) {
      await client.query(`DROP TABLE ${tables.map(quote).join(", ")} CASCADE`);
    }
  },
  identity: async (client, ctx) => {
    await client.query("DELETE FROM identities WHERE identifier <> $1", [ctx.defaultIdentifier]);
    await client.query("DELETE FROM refresh_tokens");
  },
  user: async (client, ctx) => {
    await client.query("DELETE FROM users WHERE username <> $1", [ctx.defaultIdentifier]);
  },
  apikey: async client => {
    await client.query("DELETE FROM apikeys");
  },
  function: async client => {
    await client.query("DELETE FROM functions");
  },
  storage: async client => {
    await client.query("DELETE FROM storage_objects");
  }
};

export async function runPostgresReset(
  postgresUrl: string,
  ctx: ResetContext,
  modules: ResetModule[]
): Promise<void> {
  const client = new pg.Client({connectionString: postgresUrl, connectionTimeoutMillis: 5000});
  await client.connect();
  try {
    await client.query("BEGIN");
    for (const mod of expandModules(modules)) {
      await postgresResetHandlers[mod](client, ctx);
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    await client.end();
  }
}
