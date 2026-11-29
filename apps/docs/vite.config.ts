import mdx from "@mdx-js/rollup";
import {reactRouter} from "@react-router/dev/vite";
import {defineConfig} from "vite";
import {mdxOptions} from "./plugins/mdx-options.ts";
import {CONTENT_DIR, DOCS_ROOT} from "./plugins/paths.ts";
import {docsContent} from "./plugins/vite-plugin-docs-content.ts";

export default defineConfig({
  root: DOCS_ROOT,
  base: process.env.DOCS_BASE_PATH || "/",
  cacheDir: "../../node_modules/.vite/apps/docs",
  server: {
    port: 4400,
    host: "localhost"
  },
  preview: {
    port: 4401,
    host: "localhost"
  },
  resolve: {
    alias: {
      "~": `${DOCS_ROOT}/app`
    }
  },
  plugins: [
    docsContent({
      contentDir: CONTENT_DIR,
      siteUrl: process.env.VITE_DOCS_SITE_URL?.replace(/\/$/, "")
    }),
    {enforce: "pre", ...mdx(mdxOptions)},
    reactRouter()
  ]
});
