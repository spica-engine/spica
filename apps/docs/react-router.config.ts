import type {Config} from "@react-router/dev/config";
import {listPages} from "./plugins/content-pipeline.ts";
import {CONTENT_DIR} from "./plugins/paths.ts";

export default {
  appDirectory: "app",
  buildDirectory: "build",
  ssr: false,
  future: {
    v8_middleware: true,
    v8_splitRouteModules: true,
    v8_viteEnvironmentApi: true,
    v8_passThroughRequests: true,
    v8_trailingSlashAwareDataRequests: true
  },
  basename: process.env.DOCS_BASE_PATH || "/",
  async prerender() {
    const pages = await listPages(CONTENT_DIR);
    return ["/", ...pages.map(page => `/${page.slug}`)];
  }
} satisfies Config;
