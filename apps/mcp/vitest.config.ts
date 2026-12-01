import {defineConfig} from "vitest/config";

export default defineConfig({
  cacheDir: "../../node_modules/.vite/apps/mcp",
  test: {
    environment: "node",
    include: ["tests/unit/**/*.test.ts", "tests/integration/**/*.test.ts"],
    coverage: {
      provider: "v8",
      reporter: ["text", "lcov"],
      include: ["src/**/*.ts"],
      exclude: ["src/examples/**", "src/index.ts"]
    }
  }
});
