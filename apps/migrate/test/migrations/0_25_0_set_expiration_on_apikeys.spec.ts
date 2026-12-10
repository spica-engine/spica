import {Db, getConnectionUri, getDatabaseName, start} from "@spica-server/database-testing";
import color from "cli-color/lib/supports-color";
import {run} from "@spica/migrate";
import path from "path";

process.env.TESTONLY_MIGRATION_LOOKUP_DIR = path.join(process.cwd(), "dist/src");

describe("Set expiration on apikeys", () => {
  let db: Db;
  let args: string[];

  beforeAll(() => {
    color.disableColor();
  });

  beforeEach(async () => {
    const connection = await start("replset");
    args = ["--database-uri", await getConnectionUri(), "--database-name", getDatabaseName()];
    db = connection.db(args[3]);
  });

  const migrate = () =>
    run([...args, "--from", "0.24.1", "--to", "0.25.0", "--continue-if-versions-are-equal"]);

  it("should give apikeys without expiration a finite expiration", async () => {
    await db.collection("apikey").insertOne({name: "legacy", key: "legacy-key", active: true});

    await migrate();

    const apikey = await db.collection("apikey").findOne({key: "legacy-key"});
    const remaining = apikey.expires_at.getTime() - Date.now();
    expect(remaining).toBeGreaterThan(179 * 24 * 60 * 60 * 1000);
    expect(remaining).toBeLessThanOrEqual(180 * 24 * 60 * 60 * 1000);
  });

  it("should keep the expiration of apikeys that already have one", async () => {
    const expiresAt = new Date("2030-01-01T00:00:00.000Z");
    await db
      .collection("apikey")
      .insertOne({name: "new", key: "new-key", active: true, expires_at: expiresAt});

    await migrate();

    const apikey = await db.collection("apikey").findOne({key: "new-key"});
    expect(apikey.expires_at).toEqual(expiresAt);
  });
});
