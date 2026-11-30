import fs from "node:fs/promises";
import path from "node:path";
import GithubSlugger from "github-slugger";
import type {Heading, Nodes, Parents, Root, RootContent} from "mdast";
import {toString} from "mdast-util-to-string";
import remarkFrontmatter from "remark-frontmatter";
import remarkGfm from "remark-gfm";
import remarkMdx from "remark-mdx";
import remarkParse from "remark-parse";
import remarkStringify from "remark-stringify";
import {unified} from "unified";
import YAML from "yaml";
import {componentExporters, type JsxElement} from "./markdown-components.ts";

export interface PageHeading {
  depth: number;
  id: string;
  text: string;
}

export interface PageMeta {
  slug: string;
  file: string;
  title: string;
  description: string;
  sidebarTitle: string;
  headings: PageHeading[];
}

export interface ParsedPage extends PageMeta {
  tree: Root;
}

export interface SearchDocument {
  id: string;
  slug: string;
  anchor: string;
  pageTitle: string;
  heading: string;
  text: string;
}

export interface LlmsSection {
  title: string;
  slugs: string[];
}

const parser = unified().use(remarkParse).use(remarkMdx).use(remarkGfm).use(remarkFrontmatter);

const stringifier = unified().use(remarkGfm).use(remarkStringify, {
  bullet: "-",
  emphasis: "_",
  fences: true,
  listItemIndent: "one",
  rule: "-"
});

export function slugFromFile(file: string): string {
  return file
    .replace(/\\/g, "/")
    .replace(/\.mdx$/, "")
    .replace(/(^|\/)index$/, "");
}

export async function listPageFiles(contentDir: string): Promise<string[]> {
  const entries = await fs.readdir(contentDir, {recursive: true});
  return entries
    .filter(entry => entry.endsWith(".mdx"))
    .map(entry => entry.replace(/\\/g, "/"))
    .sort();
}

function readFrontmatter(tree: Root, file: string) {
  const node = tree.children.find(child => child.type == "yaml");
  const data = node ? YAML.parse(node.value) : undefined;

  if (!data || typeof data.title != "string" || typeof data.description != "string") {
    throw new Error(`${file}: frontmatter must define "title" and "description".`);
  }

  return {
    title: data.title as string,
    description: data.description as string,
    sidebarTitle: typeof data.sidebarTitle == "string" ? data.sidebarTitle : data.title
  };
}

function collectHeadings(tree: Root): PageHeading[] {
  const slugger = new GithubSlugger();
  const headings: PageHeading[] = [];

  walk(tree, node => {
    if (node.type == "heading") {
      const text = toString(node);
      const id = slugger.slug(text);
      if (node.depth == 2 || node.depth == 3) {
        headings.push({depth: node.depth, id, text});
      }
    }
  });

  return headings;
}

function walk(node: Nodes, visitor: (node: Nodes) => void) {
  visitor(node);
  if ("children" in node) {
    for (const child of node.children) {
      walk(child as Nodes, visitor);
    }
  }
}

export function parsePage(file: string, source: string): ParsedPage {
  const tree = parser.parse(source) as Root;
  return {
    slug: slugFromFile(file),
    file,
    ...readFrontmatter(tree, file),
    headings: collectHeadings(tree),
    tree
  };
}

export async function loadPages(contentDir: string): Promise<ParsedPage[]> {
  const files = await listPageFiles(contentDir);
  return Promise.all(
    files.map(async file => parsePage(file, await fs.readFile(path.join(contentDir, file), "utf8")))
  );
}

export async function listPages(contentDir: string): Promise<PageMeta[]> {
  const pages = await loadPages(contentDir);
  return pages.map(toMeta);
}

export function toMeta({tree: _tree, ...meta}: ParsedPage): PageMeta {
  return meta;
}

function isJsx(node: RootContent): node is JsxElement {
  return node.type == "mdxJsxFlowElement" || node.type == "mdxJsxTextElement";
}

function exportChildren(parent: Parents, file: string) {
  const exported: RootContent[] = [];

  for (const child of parent.children as RootContent[]) {
    if (child.type == "yaml" || child.type == "mdxjsEsm") {
      continue;
    }
    if (child.type == "mdxFlowExpression" || child.type == "mdxTextExpression") {
      throw new Error(`${file}: JavaScript expressions can not be exported to Markdown.`);
    }

    const replacements = isJsx(child) ? exportElement(child, file) : [child];

    for (const replacement of replacements) {
      if ("children" in replacement) {
        exportChildren(replacement as Parents, file);
      }
      exported.push(replacement);
    }
  }

  (parent as {children: RootContent[]}).children = exported;
}

function exportElement(node: JsxElement, file: string): RootContent[] {
  const exporter = node.name ? componentExporters[node.name] : undefined;
  if (!exporter) {
    throw new Error(
      `${file}: <${node.name ?? "fragment"}> has no Markdown exporter. Add one to plugins/markdown-components.ts.`
    );
  }
  return exporter(node);
}

export function toMarkdownTree(page: ParsedPage): Root {
  const tree = structuredClone(page.tree);
  exportChildren(tree, page.file);
  return tree;
}

function absolutize(tree: Root, siteUrl: string) {
  if (!siteUrl) {
    return;
  }
  walk(tree, node => {
    if ((node.type == "link" || node.type == "image") && node.url.startsWith("/")) {
      node.url = `${siteUrl}${node.url}`;
    }
  });
}

export function toMarkdown(page: ParsedPage, siteUrl = ""): string {
  const tree = toMarkdownTree(page);
  absolutize(tree, siteUrl);

  const header: RootContent[] = [
    {type: "heading", depth: 1, children: [{type: "text", value: page.title}]},
    {
      type: "blockquote",
      children: [{type: "paragraph", children: [{type: "text", value: page.description}]}]
    }
  ];
  tree.children = [...header, ...tree.children];

  return stringifier.stringify(tree);
}

function sectionText(nodes: RootContent[]): string {
  const parts: string[] = [];
  for (const node of nodes) {
    walk(node, child => {
      if (child.type == "text" || child.type == "inlineCode") {
        parts.push(child.value);
      }
    });
  }
  return parts.join(" ").replace(/\s+/g, " ").trim();
}

export function toSearchDocuments(page: ParsedPage): SearchDocument[] {
  const tree = toMarkdownTree(page);
  const slugger = new GithubSlugger();
  const documents: SearchDocument[] = [];

  let current = {anchor: "", heading: page.title, nodes: [] as RootContent[]};

  const flush = () => {
    const text = sectionText(current.nodes);
    if (text || current.anchor) {
      documents.push({
        id: current.anchor ? `${page.slug}#${current.anchor}` : page.slug,
        slug: page.slug,
        anchor: current.anchor,
        pageTitle: page.title,
        heading: current.heading,
        text: current.anchor ? text : `${page.description} ${text}`.trim()
      });
    }
  };

  for (const node of tree.children) {
    if (node.type == "heading") {
      const text = toString(node as Heading);
      const id = slugger.slug(text);
      if (node.depth <= 3) {
        flush();
        current = {anchor: id, heading: text, nodes: []};
        continue;
      }
    }
    if (node.type != "code") {
      current.nodes.push(node);
    }
  }
  flush();

  return documents;
}

export function toLlmsTxt(pages: PageMeta[], sections: LlmsSection[], siteUrl: string): string {
  const bySlug = new Map(pages.map(page => [page.slug, page]));
  const lines = [
    "# Spica",
    "",
    "> Spica is an open-source backend development engine: data modeling with auto-generated REST, GraphQL and realtime APIs, cloud functions, identity and access management, storage and a customizable admin panel.",
    "",
    `Every page is also available as Markdown by appending \`.md\` to its URL. The full documentation in one file: ${siteUrl}/llms-full.txt`,
    ""
  ];

  for (const section of sections) {
    const entries = section.slugs
      .map(slug => bySlug.get(slug))
      .filter((page): page is PageMeta => !!page)
      .map(page => `- [${page.title}](${siteUrl}/${page.slug}.md): ${page.description}`);
    if (entries.length) {
      lines.push(`## ${section.title}`, "", ...entries, "");
    }
  }

  return lines.join("\n");
}

export function toLlmsFullTxt(
  pages: ParsedPage[],
  orderedSlugs: string[],
  siteUrl: string
): string {
  const bySlug = new Map(pages.map(page => [page.slug, page]));
  return orderedSlugs
    .map(slug => bySlug.get(slug))
    .filter((page): page is ParsedPage => !!page)
    .map(page => toMarkdown(page, siteUrl))
    .join("\n---\n\n");
}
