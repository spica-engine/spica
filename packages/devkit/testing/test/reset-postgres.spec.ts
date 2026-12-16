import pg from "pg";
import {postgresResetHandlers, runPostgresReset} from "../src/reset-postgres";

const ctx = {databaseName: "inst", defaultIdentifier: "spica"};

function fakeClient(bucketTables: string[] = []) {
  const queries: Array<{sql: string; values?: any[]}> = [];
  const client: any = {
    queries,
    connect: jest.fn().mockResolvedValue(undefined),
    end: jest.fn().mockResolvedValue(undefined),
    query: jest.fn(async (sql: string, values?: any[]) => {
      queries.push({sql, values});
      return {rows: sql.includes("pg_tables") ? bucketTables.map(tablename => ({tablename})) : []};
    })
  };
  return client;
}

const statements = (client: any) => client.queries.map((q: any) => q.sql);

describe("postgres reset", () => {
  afterEach(() => jest.restoreAllMocks());

  it("bucket-data empties child tables before main tables and never touches buckets", async () => {
    const client = fakeClient(["bucket_a", "bucket_a__lines", "bucket_b"]);
    await postgresResetHandlers["bucket-data"](client, ctx);

    expect(statements(client).filter((sql: string) => sql.startsWith("DELETE"))).toEqual([
      'DELETE FROM "bucket_a__lines"',
      'DELETE FROM "bucket_a"',
      'DELETE FROM "bucket_b"'
    ]);
  });

  it("bucket also removes the schemas and drops the data tables", async () => {
    const client = fakeClient(["bucket_a", "bucket_a__lines"]);
    await postgresResetHandlers["bucket"](client, ctx);

    expect(statements(client)).toContain("DELETE FROM buckets");
    expect(statements(client)).toContain('DROP TABLE "bucket_a__lines", "bucket_a" CASCADE');
  });

  it("deletes with DELETE rather than TRUNCATE so change triggers fire", async () => {
    const client = fakeClient();
    for (const handler of Object.values(postgresResetHandlers)) {
      await handler(client, ctx);
    }
    expect(statements(client).some((sql: string) => /TRUNCATE/i.test(sql))).toBe(false);
  });

  it("keeps the default identity and user", async () => {
    const client = fakeClient();
    await postgresResetHandlers.identity(client, ctx);
    await postgresResetHandlers.user(client, ctx);

    expect(client.queries).toEqual(
      expect.arrayContaining([
        {sql: "DELETE FROM identities WHERE identifier <> $1", values: ["spica"]},
        {sql: "DELETE FROM users WHERE username <> $1", values: ["spica"]}
      ])
    );
  });

  it("clears api keys, functions and storage objects", async () => {
    const client = fakeClient();
    await postgresResetHandlers.apikey(client, ctx);
    await postgresResetHandlers.function(client, ctx);
    await postgresResetHandlers.storage(client, ctx);

    expect(statements(client)).toEqual([
      "DELETE FROM apikeys",
      "DELETE FROM functions",
      "DELETE FROM storage_objects"
    ]);
  });

  describe("runPostgresReset", () => {
    function wire(client: any) {
      jest.spyOn(pg, "Client").mockImplementation(() => client);
    }

    it("runs the modules in one transaction and closes the connection", async () => {
      const client = fakeClient();
      wire(client);
      await runPostgresReset("postgres://x", ctx, ["apikey"]);

      expect(statements(client)).toEqual(["BEGIN", "DELETE FROM apikeys", "COMMIT"]);
      expect(client.end).toHaveBeenCalled();
    });

    it("rolls back and rethrows when a statement fails", async () => {
      const client = fakeClient();
      client.query.mockImplementation(async (sql: string) => {
        if (sql === "DELETE FROM apikeys") throw new Error("boom");
        return {rows: []};
      });
      wire(client);

      await expect(runPostgresReset("postgres://x", ctx, ["apikey"])).rejects.toThrow("boom");
      expect(client.query).toHaveBeenCalledWith("ROLLBACK");
      expect(client.end).toHaveBeenCalled();
    });

    it("expands 'all' like the mongodb reset", async () => {
      const client = fakeClient();
      wire(client);
      await runPostgresReset("postgres://x", ctx, ["all"]);
      expect(statements(client)).toContain("DELETE FROM users WHERE username <> $1");
    });
  });
});
