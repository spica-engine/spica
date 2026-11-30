import type {Options} from "@mdx-js/rollup";
import rehypeShiki from "@shikijs/rehype";
import {transformerMetaHighlight} from "@shikijs/transformers";
import rehypeSlug from "rehype-slug";
import remarkFrontmatter from "remark-frontmatter";
import remarkGfm from "remark-gfm";
import remarkMdxFrontmatter from "remark-mdx-frontmatter";
import type {ShikiTransformer} from "shiki";

export const CODE_LANGUAGES = [
  "bash",
  "dockerfile",
  "dotenv",
  "graphql",
  "html",
  "http",
  "javascript",
  "json",
  "jsx",
  "shellsession",
  "text",
  "tsx",
  "typescript",
  "yaml"
];

const transformerMetaAttributes: ShikiTransformer = {
  name: "spica-docs:meta-attributes",
  pre(node) {
    const meta = this.options.meta?.__raw ?? "";
    const title = /title="([^"]+)"/.exec(meta)?.[1];
    if (title) {
      node.properties["data-title"] = title;
    }
    node.properties["data-language"] = this.options.lang;
  }
};

export const mdxOptions: Options = {
  remarkPlugins: [remarkFrontmatter, [remarkMdxFrontmatter, {name: "frontmatter"}], remarkGfm],
  rehypePlugins: [
    rehypeSlug,
    [
      rehypeShiki,
      {
        themes: {light: "github-light", dark: "github-dark"},
        defaultColor: false,
        langs: CODE_LANGUAGES,
        fallbackLanguage: "text",
        transformers: [transformerMetaHighlight(), transformerMetaAttributes]
      }
    ]
  ]
};
