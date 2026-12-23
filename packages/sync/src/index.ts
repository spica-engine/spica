// Public surface of the Spica resource-sync engine.
//
// Consumed by `@spica/cli` (the `spica project sync/apply/fetch/dev` commands)
// and by `@spica-devkit/testing` (to install CLI-format resources into a
// disposable instance). Keep this barrel stable — it is the contract both
// consumers import against.

export * from "./types";
export * from "./http";
export * from "./concurrency";
export * from "./reporter";
export * from "./fs-utils";
export * from "./source";
export * from "./planner";
export * from "./record-key";
export * from "./values";
export * from "./permission";
export * from "./modules/index";

// Individual resource modules (the barrel above only exposes the aggregate
// ALL_MODULES / resolveModules helpers).
export {bucketModule} from "./modules/bucket";
export {configModule} from "./modules/config";
export {envVarModule} from "./modules/env-var";
export {functionModule} from "./modules/function";
export {policyModule} from "./modules/policy";
export {secretModule} from "./modules/secret";
export * from "./markdown";
