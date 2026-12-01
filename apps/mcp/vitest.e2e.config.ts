import {defineConfig} from "vitest/config";

export default defineConfig({
  cacheDir: "../../node_modules/.vite/apps/mcp-e2e",
  test: {
    environment: "node",
    include: ["tests/e2e/**/*.test.ts"],
    testTimeout: 60000
  }
});
