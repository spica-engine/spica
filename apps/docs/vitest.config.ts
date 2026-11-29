import {defineConfig} from "vitest/config";
import {DOCS_ROOT} from "./plugins/paths.ts";

export default defineConfig({
  root: DOCS_ROOT,
  cacheDir: "../../node_modules/.vite/apps/docs-test",
  resolve: {
    alias: {
      "~": `${DOCS_ROOT}/app`
    }
  },
  test: {
    include: ["test/**/*.test.ts"],
    environment: "node"
  }
});
