declare module "virtual:docs-pages" {
  import type {PageMeta} from "../plugins/content-pipeline";
  export const pages: PageMeta[];
}

declare module "*.mdx" {
  import type {MDXProps} from "mdx/types";
  export const frontmatter: {title: string; description: string; sidebarTitle?: string};
  export default function MDXContent(props: MDXProps): JSX.Element;
}

interface ImportMetaEnv {
  readonly VITE_DOCS_SITE_URL?: string;
}
