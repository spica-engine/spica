import caporalCore from "@caporal/core";
const {program} = caporalCore;

import "./src/console";
import assetApply from "./src/commands/asset/apply";
import assetDelete from "./src/commands/asset/delete";
import bucketOrm from "./src/commands/bucket/orm";
import contextLs from "./src/commands/context/ls";
import contextRemove from "./src/commands/context/remove";
import contextSet from "./src/commands/context/set";
import contextSwitch from "./src/commands/context/switch";
import guardRemove from "./src/commands/guard/remove";
import guardSet from "./src/commands/guard/set";
import guardShow from "./src/commands/guard/show";
import functionOrm from "./src/commands/function/orm";
import projectLs from "./src/commands/project/ls";
import projectRemove from "./src/commands/project/remove";
import projectStart from "./src/commands/project/start";
import projectSync from "./src/commands/project/sync";
import projectUpgrade from "./src/commands/project/upgrade";
import plan from "./src/commands/sync/plan";
import apply from "./src/commands/sync/apply";
import fetch from "./src/commands/sync/fetch";
import dev from "./src/commands/sync/dev";
import {envSet, secretSet} from "./src/commands/value/set";
import {joinHelpCommandWords} from "./src/help-args";
import {readPackageVersion} from "./src/version";

export function run(argv?: string[]) {
  program
    .version(readPackageVersion(import.meta.url))
    .name("spica")
    .bin("spica")
    .description("Command line interface for spica.");

  assetApply(program);
  assetDelete(program);
  bucketOrm(program);
  contextLs(program);
  contextRemove(program);
  contextSet(program);
  contextSwitch(program);
  guardRemove(program);
  guardSet(program);
  guardShow(program);
  functionOrm(program);
  projectLs(program);
  projectRemove(program);
  projectStart(program);
  projectSync(program);
  projectUpgrade(program);
  plan(program);
  apply(program);
  fetch(program);
  dev(program);
  envSet(program);
  secretSet(program);

  return program.run(joinHelpCommandWords(argv ?? process.argv.slice(2)));
}
