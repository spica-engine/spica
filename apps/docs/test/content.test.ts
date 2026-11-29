import {beforeAll, describe, expect, it} from "vitest";
import {navigation, orderedSlugs} from "../app/content/navigation.ts";
import {
  loadPages,
  toMarkdown,
  toSearchDocuments,
  type ParsedPage
} from "../plugins/content-pipeline.ts";
import {componentExporters} from "../plugins/markdown-components.ts";
import {CONTENT_DIR} from "../plugins/paths.ts";
import {generatedFiles} from "../plugins/vite-plugin-docs-content.ts";

let pages: ParsedPage[];

beforeAll(async () => {
  pages = await loadPages(CONTENT_DIR);
});

describe("content", () => {
  it("lists every page in the navigation exactly once", () => {
    const slugs = orderedSlugs();
    expect(new Set(slugs).size).toBe(slugs.length);
    expect([...slugs].sort()).toEqual(pages.map(page => page.slug).sort());
  });

  it("gives every section at least one page", () => {
    for (const section of navigation) {
      expect(section.groups.flatMap(group => group.pages).length).toBeGreaterThan(0);
    }
  });

  it("exports every page to Markdown without JSX", () => {
    for (const page of pages) {
      const markdown = toMarkdown(page);
      expect(markdown.startsWith(`# ${page.title}\n`)).toBe(true);
      expect(markdown).not.toMatch(/^<[A-Z][A-Za-z]*[\s/>]/m);
    }
  });

  it("creates search documents for every page", () => {
    for (const page of pages) {
      expect(toSearchDocuments(page).length).toBeGreaterThan(0);
    }
  });

  it("keeps descriptions short enough for search results and meta tags", () => {
    for (const page of pages) {
      expect(page.description.length, page.slug).toBeLessThanOrEqual(220);
    }
  });
});

describe("generated files", () => {
  it("contains a Markdown file per page, llms.txt, llms-full.txt and the search index", () => {
    const files = generatedFiles(pages, "https://docs.example.com");
    for (const page of pages) {
      expect(files.has(`${page.slug}.md`)).toBe(true);
    }
    expect(files.get("llms.txt")).toContain(
      "](https://docs.example.com/get-started/introduction.md)"
    );
    expect(files.get("llms-full.txt")).toContain("# Introduction");
    expect(JSON.parse(files.get("search-index.json")!).length).toBeGreaterThan(pages.length);
  });
});

describe("components", () => {
  it("has a Markdown exporter for every component available to MDX", async () => {
    const {contentComponents} = await import("../app/lib/mdx-components.tsx");
    expect(Object.keys(componentExporters).sort()).toEqual(
      expect.arrayContaining(Object.keys(contentComponents).sort())
    );
  });
});
