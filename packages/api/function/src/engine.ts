import {Inject, Injectable, Logger, Optional, OnModuleDestroy, OnModuleInit} from "@nestjs/common";
import {COLLECTION_NAMES, CollectionNames, Id, Keyed} from "@spica-server/interface-data";
import {Scheduler} from "@spica-server/function-scheduler";
import {
  FUNCTION_ASSET_REPOSITORY,
  FunctionAssetRepository
} from "@spica-server/interface-function-asset-storage";
import {DelegatePkgManager} from "@spica-server/interface-function-pkgmanager";
import fs from "fs";
import {JSONSchema7} from "json-schema";
import path from "path";
import {
  FunctionService,
  EnvVarFunctionsChange,
  SecretFunctionsChange
} from "@spica-server/function-services";
import {
  CollectionSlug,
  Options,
  FUNCTION_OPTIONS,
  COLL_SLUG,
  Function,
  FunctionChangePlan,
  FUNCTION_REPOSITORY,
  FunctionRepository,
  SCHEMA,
  SchemaWithName
} from "@spica-server/interface-function";

import {createPlan, mergePlans, refreshPlan, placeholderRefreshPlan} from "./change.js";
import {PlanExecutor} from "./plan-executor.js";
import {FunctionAssetReconciler} from "./asset-reconciler.js";
import {SelfWriteTracker} from "./asset-write-tracker.js";
import {FunctionPreparationService} from "./function-preparation.service.js";
import {FunctionDependents} from "./function-dependents.js";
import {applyAssetChange} from "./asset-pipeline.js";
import {FunctionAssetFilename} from "@spica-server/interface-function-asset-storage";

import HttpSchema from "./schema/http.json" with {type: "json"};
import ScheduleSchema from "./schema/schedule.json" with {type: "json"};
import FirehoseSchema from "./schema/firehose.json" with {type: "json"};
import SystemSchema from "./schema/system.json" with {type: "json"};
import RabbitMQSchema from "./schema/rabbitmq.json" with {type: "json"};
import GrpcSchema from "./schema/grpc.json" with {type: "json"};
import * as CRUD from "./crud.js";
import {ClassCommander} from "@spica-server/replication";
import {CommandType} from "@spica-server/interface-replication";
import {Package} from "@spica-server/interface-function-pkgmanager";
import {idOf} from "@spica-server/data";

@Injectable()
export class FunctionEngine implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(FunctionEngine.name);

  readonly schemas = new Map<string, unknown>([
    ["http", HttpSchema],
    ["schedule", ScheduleSchema],
    ["firehose", FirehoseSchema],
    ["system", SystemSchema],
    ["rabbitmq", RabbitMQSchema],
    ["grpc", GrpcSchema]
  ]);
  readonly runSchemas = new Map<string, JSONSchema7>();
  private cmdSubs: {unsubscribe: () => void};
  private watchEnvSubs: {unsubscribe: () => void};
  private watchSecretSubs: {unsubscribe: () => void};

  constructor(
    private fs: FunctionService,
    @Inject(COLLECTION_NAMES) private collectionNames: CollectionNames,
    private scheduler: Scheduler,
    @Optional() private commander: ClassCommander,
    @Inject(FUNCTION_OPTIONS) private options: Options,
    @Optional() @Inject(SCHEMA) schema: SchemaWithName,
    @Optional() @Inject(COLL_SLUG) collSlug: CollectionSlug,
    private executor: PlanExecutor,
    private reconciler: FunctionAssetReconciler,
    @Inject(FUNCTION_ASSET_REPOSITORY) private assetService: FunctionAssetRepository,
    private tracker: SelfWriteTracker,
    private preparationService: FunctionPreparationService,
    private dependents: FunctionDependents,
    @Inject(FUNCTION_REPOSITORY) private functions: FunctionRepository
  ) {
    if (schema) {
      this.schemas.set(schema.name, schema.schema);
    }

    this.schemas.set("database", () => getDatabaseSchema(this.collectionNames, collSlug));

    this.watchEnvSubs = this.fs.watchFunctionsForEnvChanges().subscribe({
      next: change => this.onEnvVarChange(change),
      error: err =>
        this.logger.error(
          `Error received on listening functions for environment variable changes. Reason: ${JSON.stringify(err)}`
        )
    });

    this.watchSecretSubs = this.fs.watchFunctionsForSecretChanges().subscribe({
      next: change => this.onSecretChange(change),
      error: err =>
        this.logger.error(
          `Error received on listening functions for secret changes. Reason: ${JSON.stringify(err)}`
        )
    });
  }

  private onEnvVarChange({fns, envVarId, operationType}: EnvVarFunctionsChange) {
    return this.forEachFunction(fns, async fn => {
      if (operationType == "delete") {
        await CRUD.environment.removeReference(this.functions, idOf(fn), envVarId);
      }
      await this.applyLocally(placeholderRefreshPlan(fn, "ENV"));
    });
  }

  private onSecretChange({fns, secretId, secretKeys, operationType}: SecretFunctionsChange) {
    return this.forEachFunction(fns, async fn => {
      if (operationType == "delete") {
        await CRUD.secret.removeReference(this.functions, idOf(fn), secretId);
      }
      await this.applyLocally(placeholderRefreshPlan(fn, "SECRET", secretKeys));
    });
  }

  private forEachFunction<F extends Keyed<object>>(fns: F[], handle: (fn: F) => Promise<void>) {
    return Promise.all(
      fns.map(fn =>
        handle(fn).catch(err =>
          this.logger.error(
            `Failed to refresh function ${idOf(fn)} after a resource change. Reason: ${err instanceof Error ? err.message : err}`
          )
        )
      )
    );
  }

  onModuleInit() {
    const startupSequence = async () => {
      const fns = await this.functions.findAll();
      await this.reconciler.backfill(fns);
      await this.reconciler.reconcileAll(fns);
      await this.registerTriggers();
      if (this.commander) {
        // trigger updates should be published to the other replicas except initial trigger registration
        this.cmdSubs = this.commander.register(this, [this.applyChangePlan], CommandType.SYNC);
      }
    };
    return startupSequence();
  }

  registerTriggers() {
    return this.updateTriggers(true);
  }

  unregisterTriggers() {
    return this.updateTriggers(false);
  }

  private updateTriggers(register: boolean) {
    return this.functions.findAll().then(fns => {
      const plan = mergePlans(
        fns.map(fn => (register ? createPlan(null, fn) : createPlan(fn, null)))
      );
      return this.applyChangePlan(plan);
    });
  }

  onModuleDestroy() {
    if (this.commander) {
      this.cmdSubs.unsubscribe();
    }
    this.watchEnvSubs.unsubscribe();
    if (this.watchSecretSubs) {
      this.watchSecretSubs.unsubscribe();
    }
    return this.unregisterTriggers();
  }

  applyChangePlan(plan: FunctionChangePlan): Promise<void> {
    return this.executor.apply(plan);
  }

  refreshLocally(functionId: string): Promise<void> {
    return this.applyLocally(refreshPlan(functionId));
  }

  async refreshWithDependents(fn: Function): Promise<void> {
    return this.applyLocally(await this.dependents.refreshPlan(fn));
  }

  private applyLocally(plan: FunctionChangePlan): Promise<void> {
    return this.executor.apply(plan);
  }

  private getDefaultPackageManager(): DelegatePkgManager {
    return this.scheduler.pkgmanagers.get("node");
  }

  private getFunctionRoot(fn: Function) {
    return path.join(this.options.root, fn.name);
  }

  async prepareFunction(fn: Function): Promise<void> {
    return this.preparationService.prepare(fn);
  }

  async storeAssets(
    fn: Keyed<Function>,
    filename: FunctionAssetFilename,
    op: () => Promise<Buffer>
  ): Promise<void> {
    return applyAssetChange(fn, filename, op, this.reconciler, this.assetService, this.tracker);
  }

  getIndexFilename(fn: Function): FunctionAssetFilename {
    return this.getFunctionBuilder(fn).description.entrypoints.build as FunctionAssetFilename;
  }

  async removeAssets(fn: Keyed<Function>): Promise<void> {
    return this.reconciler.deleteAll(fn);
  }

  moveAssets(fn: Keyed<Function>, toName: string): Promise<void> {
    return this.reconciler.moveAssets(fn, toName);
  }

  getPackages(fn: Function): Promise<Package[]> {
    return this.getDefaultPackageManager().ls(this.getFunctionRoot(fn));
  }

  installPackages(fn: Function, qualifiedNames: string | string[]): Promise<void> {
    return this.preparationService.installPackages(fn, qualifiedNames);
  }

  removePackage(fn: Function, name: string): Promise<void> {
    return this.getDefaultPackageManager().uninstall(this.getFunctionRoot(fn), name);
  }

  async createFunction(fn: Function) {
    const functionRoot = this.getFunctionRoot(fn);
    const functionBuilder = this.getFunctionBuilder(fn);
    await fs.promises.mkdir(functionRoot, {recursive: true});
    // See: https://docs.npmjs.com/files/package.json#dependencies
    const packageJson = {
      name: fn.name,
      description: fn.description || "No description.",
      version: "0.0.1",
      private: true,
      keywords: ["spica", "function", "node.js"],
      license: "UNLICENSED",
      main: path.join(".", this.options.outDir, functionBuilder.description.entrypoints.runtime)
    };

    return fs.promises.writeFile(
      path.join(functionRoot, "package.json"),
      JSON.stringify(packageJson, null, 2)
    );
  }

  deleteFunction(fn: Function) {
    return this.preparationService.deleteFunctionDirectory(fn.name);
  }

  build(fn: Function) {
    return this.preparationService.build(fn);
  }

  async update(fn: Function, index: string): Promise<void> {
    return this.preparationService.writeFileBuffer(
      fn,
      this.getIndexFilename(fn),
      Buffer.from(index, "utf-8")
    );
  }

  async restoreIndex(fn: Function, previous: string | null): Promise<void> {
    if (previous === null) {
      return this.preparationService.removeFile(fn, this.getIndexFilename(fn));
    }
    return this.update(fn, previous);
  }

  readLockfile(fn: Function): Promise<Buffer | null> {
    return this.preparationService.readFileBuffer(fn, "package-lock.json");
  }

  read(fn: Function, scope: "index" | "dependency" | "tsconfig"): Promise<string> {
    let filename: string;
    switch (scope) {
      case "index":
        filename = this.getIndexFilename(fn);
        break;
      case "dependency":
        filename = "package.json";
        break;
      case "tsconfig":
        filename = "tsconfig.json";
        break;
      default:
        throw new Error(`Unknown read scope: "${scope}"`);
    }
    return this.preparationService.readFileBuffer(fn, filename).then(buf => {
      if (buf === null) return Promise.reject("Not Found");
      return buf.toString();
    });
  }

  getSchema(name: string): Promise<JSONSchema7 | null> {
    const schema = this.schemas.get(name);
    if (schema) {
      if (typeof schema == "function") {
        return schema();
      } else {
        return Promise.resolve(schema);
      }
    }
    return Promise.resolve(null);
  }

  private getFunctionBuilder(fn: Function) {
    return this.scheduler.builders.get(fn.language);
  }

  getFunctionBuildEntrypoint(fn: Function) {
    const builder = this.getFunctionBuilder(fn);
    return path.join(this.options.root, fn.name, builder.description.entrypoints.build);
  }
}

export function getDatabaseSchema(
  collectionNames: CollectionNames,
  collSlug: CollectionSlug = id => Promise.resolve(id)
): Promise<JSONSchema7> {
  return collectionNames.list().then(async names => {
    const collSlugMap: Map<string, string> = new Map();

    for (const name of names) {
      collSlugMap.set(name, await collSlug(name));
    }

    const schema: JSONSchema7 = {
      $id: "http://spica.internal/function/enqueuer/database",
      type: "object",
      required: ["collection", "type"],
      properties: {
        collection: {
          title: "Collection Name",
          type: "string",
          //@ts-ignore
          viewEnum: Array.from(collSlugMap.values()),
          enum: Array.from(collSlugMap.keys()),
          description: "Collection name that the event will be tracked on"
        },
        type: {
          title: "Operation type",
          description: "Operation type that must be performed in the specified collection",
          type: "string",
          enum: collectionNames.changeOperations().map(operation => operation.toUpperCase())
        }
      },
      additionalProperties: false
    };
    return schema;
  });
}
