import type {MDXProps} from "mdx/types";
import type {ComponentType} from "react";
import {pages} from "virtual:docs-pages";
import type {PageMeta} from "../../plugins/content-pipeline";
import {findSection, navigation, orderedSlugs, type NavGroup, type NavSection} from "./navigation";

export type {PageMeta};

interface PageModule {
  default: ComponentType<MDXProps>;
}

const moduleLoaders = import.meta.glob<PageModule>("../../content/**/*.mdx");
const loadedModules = new Map<string, PageModule>();
const pagesBySlug = new Map(pages.map(page => [page.slug, page]));

export function normalizeSlug(pathname: string): string {
  const basename = import.meta.env.BASE_URL.replace(/\/$/, "");
  const withoutBase = pathname.startsWith(basename) ? pathname.slice(basename.length) : pathname;
  return decodeURIComponent(withoutBase).replace(/^\/+|\/+$/g, "");
}

export function getPage(slug: string): PageMeta | undefined {
  return pagesBySlug.get(slug);
}

export function getAllPages(): PageMeta[] {
  return pages;
}

export async function loadPageModule(page: PageMeta): Promise<PageModule> {
  const cached = loadedModules.get(page.slug);
  if (cached) {
    return cached;
  }
  const loader = moduleLoaders[`../../content/${page.file}`];
  if (!loader) {
    throw new Error(`No MDX module for ${page.file}`);
  }
  const module = await loader();
  loadedModules.set(page.slug, module);
  return module;
}

export function getLoadedPageModule(slug: string): PageModule {
  const module = loadedModules.get(slug);
  if (!module) {
    throw new Error(`The page module for "${slug}" must be loaded before it renders.`);
  }
  return module;
}

export async function preloadPageForPath(pathname: string) {
  const page = getPage(normalizeSlug(pathname));
  if (page) {
    await loadPageModule(page);
  }
}

export interface PageLocation {
  section?: NavSection;
  group?: NavGroup;
  previous?: PageMeta;
  next?: PageMeta;
}

export function locatePage(slug: string): PageLocation {
  const section = findSection(slug);
  const group = section?.groups.find(candidate => candidate.pages.includes(slug));
  const order = orderedSlugs();
  const index = order.indexOf(slug);
  return {
    section,
    group,
    previous: index > 0 ? getPage(order[index - 1]) : undefined,
    next: index >= 0 && index < order.length - 1 ? getPage(order[index + 1]) : undefined
  };
}

export function sectionHref(section: NavSection): string {
  return `/${section.groups[0].pages[0]}`;
}

export {navigation};
