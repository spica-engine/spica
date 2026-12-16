import crypto from "crypto";
import {DockerOrchestrator} from "./docker";
import {api, createClient} from "./http";
import {assertSelectionModules, resourceInstaller} from "./resources";

import {runReset, ResetContext} from "./reset";
import {runPostgresReset} from "./reset-postgres";
import {DatabaseType, ResetModule, SpicaInstance, StartOptions, TeardownOptions} from "./interface";

/** Internal connection + credential bundle; never exposed on the public instance. */
interface InstanceInternals {
  name: string;
  url: string;
  database: DatabaseType;
  databaseUrl: string;
  databaseName: string;
  identifier: string;
  password: string;
}

function databaseArgs(opts: {
  database: DatabaseType;
  name: string;
  postgresPassword: string;
}): string[] {
  if (opts.database === "postgresql") {
    return [
      "--database-type=postgresql",
      `--database-uri=postgres://postgres:${opts.postgresPassword}@${opts.name}-db-0:5432/postgres`
    ];
  }
  return [
    `--database-name=${opts.name}`,
    `--database-replica-set=${opts.name}`,
    `--database-uri=mongodb://${opts.name}-db-0`
  ];
}

function buildApiArgs(opts: {
  database: DatabaseType;
  postgresPassword: string;
  name: string;
  port: number;
  identifier: string;
  password: string;
  masterKey: string;
  passportSecret: string;
  apiOptions: Record<string, string | number | boolean>;
}): string[] {
  // User-supplied flags first; instance-critical flags after so they win on collision.
  const args = Object.entries(opts.apiOptions).map(([key, value]) => `--${key}=${value}`);
  return [
    ...args,
    ...databaseArgs(opts),
    `--public-url=http://localhost:${opts.port}`,
    `--passport-secret=${opts.passportSecret}`,
    `--passport-default-identity-identifier=${opts.identifier}`,
    `--passport-default-identity-password=${opts.password}`,
    `--master-key=${opts.masterKey}`,
    `--persistent-path=/var/data`
  ];
}

class SpicaInstanceImpl implements SpicaInstance {
  /** The only thing a test writer sees — everything else is the test writer's own concern. */
  readonly publicUrl: string;

  private readonly internals: InstanceInternals;
  private readonly orchestrator: DockerOrchestrator;

  constructor(init: {internals: InstanceInternals; orchestrator: DockerOrchestrator}) {
    this.internals = init.internals;
    this.publicUrl = init.internals.url;
    this.orchestrator = init.orchestrator;
  }

  async waitForReady(timeoutMs?: number): Promise<void> {
    const {url, identifier, password} = this.internals;
    await api.awaitReady(url, identifier, password, timeoutMs);
  }

  reset(modules: ResetModule[] = ["all"]): Promise<void> {
    const ctx: ResetContext = {
      databaseName: this.internals.databaseName,
      defaultIdentifier: this.internals.identifier
    };
    const {database, databaseUrl} = this.internals;
    return database === "postgresql"
      ? runPostgresReset(databaseUrl, ctx, modules)
      : runReset(databaseUrl, ctx, modules);
  }

  teardown(options: TeardownOptions = {}): Promise<void> {
    return this.orchestrator.teardown(this.internals.name, options.retainVolumes ?? false);
  }
}

/**
 * Start a disposable Spica instance (single-node mongo replica set or postgres + api only) and, unless
 * disabled, install the resources found in `resourcePath` — in one step. The returned handle
 * exposes only `publicUrl` plus `waitForReady`/`reset`/`teardown`; authenticating and acting
 * against the server is the test writer's job (point another devkit at `publicUrl` with the
 * identifier/password passed here, default "spica"/"spica").
 */
export async function start(options: StartOptions = {}): Promise<SpicaInstance> {
  const name = options.name || `spica-test-${crypto.randomBytes(4).toString("hex")}`;
  const version = options.version || "latest";
  const database = options.database || "mongodb";
  const mongoVersion = options.mongoVersion || "8.0";
  const postgresVersion = options.postgresVersion || "18";
  const postgresPassword = crypto.randomBytes(16).toString("hex");
  const identifier = options.identifier || "spica";
  const password = options.password || "spica";
  const masterKey = options.masterKey || crypto.randomBytes(16).toString("hex");
  const resourcePath = options.resourcePath || "./";
  const imagePullPolicy = options.imagePullPolicy || "if-not-present";
  const installResources = options.installResources ?? true;
  const passportSecret = crypto.randomBytes(16).toString("hex");

  // Fail fast on a bad selection (typo in a module name) before booting a container.
  if (installResources !== true && installResources !== false) {
    assertSelectionModules(installResources);
  }

  // get-port is ESM-only; load it dynamically so the CommonJS build keeps working.
  const getPort = (await import("get-port")).default;
  const [port, databasePort] = await Promise.all([
    getPort(options.port ? {port: options.port} : undefined),
    getPort()
  ]);
  const url = `http://localhost:${port}`;
  const databaseUrl =
    database === "postgresql"
      ? `postgres://postgres:${postgresPassword}@localhost:${databasePort}/postgres`
      : `mongodb://localhost:${databasePort}/?directConnection=true`;

  const orchestrator = new DockerOrchestrator();

  try {
    const databaseImage =
      database === "postgresql"
        ? {image: "spicaengine/postgres", tag: postgresVersion}
        : {image: "mongo", tag: mongoVersion};
    await orchestrator.ensureImages(version, databaseImage, imagePullPolicy);
    const network = await orchestrator.createNetwork(name);
    if (database === "postgresql") {
      await orchestrator.startPostgres(
        name,
        postgresVersion,
        databasePort,
        postgresPassword,
        network
      );
      await orchestrator.waitPostgresReady(name);
    } else {
      await orchestrator.startMongo(name, mongoVersion, databasePort, network);
      await orchestrator.initReplicaSet(name);
    }

    const args = buildApiArgs({
      database,
      postgresPassword,
      name,
      port,
      identifier,
      password,
      masterKey,
      passportSecret,
      apiOptions: options.apiOptions || {}
    });
    await orchestrator.startApi(name, port, version, args, network);

    // A successful login is the readiness gate (works across api versions). The default
    // identity is granted every *FullAccess policy at bootstrap, so its IDENTITY token is all
    // we need to install resources — no separate api key.
    const token = await api.awaitReady(
      url,
      identifier,
      password,
      options.readyTimeoutMs ?? 120_000
    );

    if (installResources !== false) {
      const http = createClient(url, `IDENTITY ${token}`);
      await resourceInstaller.install(http, resourcePath, {
        selection: installResources === true ? undefined : installResources
      });
    }

    return new SpicaInstanceImpl({
      internals: {name, url, database, databaseUrl, databaseName: name, identifier, password},
      orchestrator
    });
  } catch (error) {
    // Never leak a half-started instance.
    await orchestrator
      .teardown(name, false)
      .catch(teardownErr =>
        console.warn(`[spica/testing] cleanup teardown failed: ${teardownErr}`)
      );
    throw error;
  }
}
