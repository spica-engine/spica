import fs from "node:fs/promises";
import path from "node:path";
import type {Plugin, ResolvedConfig} from "vite";
import {navigation, orderedSlugs} from "../app/content/navigation.ts";
import {
  loadPages,
  toLlmsFullTxt,
  toLlmsTxt,
  toMarkdown,
  toMeta,
  toSearchDocuments,
  type ParsedPage
} from "./content-pipeline.ts";

const PAGES_MODULE_ID = "virtual:docs-pages";
const RESOLVED_PAGES_MODULE_ID = "\0" + PAGES_MODULE_ID;

export interface DocsContentOptions {
  contentDir: string;
  siteUrl?: string;
}

function llmsSections() {
  return navigation.map(section => ({
    title: section.title,
    slugs: section.groups.flatMap(group => group.pages)
  }));
}

export function generatedFiles(pages: ParsedPage[], siteUrl: string): Map<string, string> {
  const files = new Map<string, string>();

  for (const page of pages) {
    files.set(`${page.slug}.md`, toMarkdown(page, siteUrl));
  }

  files.set("llms.txt", toLlmsTxt(pages.map(toMeta), llmsSections(), siteUrl));
  files.set("llms-full.txt", toLlmsFullTxt(pages, orderedSlugs(), siteUrl));
  files.set("search-index.json", JSON.stringify(pages.flatMap(toSearchDocuments)));

  return files;
}

const CONTENT_TYPES: Record<string, string> = {
  ".md": "text/markdown; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".json": "application/json; charset=utf-8"
};

export function docsContent({contentDir, siteUrl = ""}: DocsContentOptions): Plugin {
  let config: ResolvedConfig;
  let cache: Promise<ParsedPage[]> | undefined;

  const pages = () => (cache ??= loadPages(contentDir));

  return {
    name: "spica-docs-content",

    configResolved(resolved) {
      config = resolved;
    },

    resolveId(id) {
      return id == PAGES_MODULE_ID ? RESOLVED_PAGES_MODULE_ID : undefined;
    },

    async load(id) {
      if (id != RESOLVED_PAGES_MODULE_ID) {
        return undefined;
      }
      const metas = (await pages()).map(toMeta);
      return `export const pages = ${JSON.stringify(metas)};`;
    },

    configureServer(server) {
      server.watcher.add(contentDir);

      const invalidate = (file: string) => {
        if (!file.startsWith(contentDir)) {
          return;
        }
        cache = undefined;
        for (const environment of Object.values(server.environments)) {
          const module = environment.moduleGraph.getModuleById(RESOLVED_PAGES_MODULE_ID);
          if (module) {
            environment.moduleGraph.invalidateModule(module);
          }
        }
      };
      server.watcher.on("change", invalidate);
      server.watcher.on("add", invalidate);
      server.watcher.on("unlink", invalidate);

      server.middlewares.use(async (request, response, next) => {
        const base = config.base.replace(/\/$/, "");
        const url = decodeURIComponent((request.url ?? "").split("?")[0]);
        if (!url.startsWith(base)) {
          return next();
        }
        const name = url.slice(base.length).replace(/^\//, "");
        const extension = path.extname(name);
        if (!CONTENT_TYPES[extension]) {
          return next();
        }

        try {
          const files = generatedFiles(await pages(), "");
          const body = files.get(name);
          if (body == undefined) {
            return next();
          }
          response.setHeader("Content-Type", CONTENT_TYPES[extension]);
          response.end(body);
        } catch (error) {
          next(error);
        }
      });
    },

    async writeBundle(options) {
      if (this.environment.config.consumer != "client" || !options.dir) {
        return;
      }
      const files = generatedFiles(await pages(), siteUrl);
      await Promise.all(
        [...files].map(async ([name, body]) => {
          const target = path.join(options.dir!, name);
          await fs.mkdir(path.dirname(target), {recursive: true});
          await fs.writeFile(target, body);
        })
      );
    }
  };
}
