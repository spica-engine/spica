import type {MetaDescriptor} from "react-router";
import {pageTitle, SITE_DESCRIPTION, SITE_NAME} from "./site";

interface PageMetaOptions {
  title?: string;
  description?: string;
  path: string;
}

// Static hosts such as GitHub Pages redirect /page to /page/, and a canonical URL must not redirect.
export function canonicalUrl(siteUrl: string, path: string) {
  return `${siteUrl.replace(/\/$/, "")}${path.replace(/\/$/, "")}/`;
}

export function pageMeta({
  title,
  description = SITE_DESCRIPTION,
  path
}: PageMetaOptions): MetaDescriptor[] {
  const siteUrl = import.meta.env.VITE_DOCS_SITE_URL?.replace(/\/$/, "");
  const fullTitle = pageTitle(title);
  const image = `${siteUrl ?? ""}${import.meta.env.BASE_URL}brand/spica-mark-512.png`;

  return [
    {title: fullTitle},
    {name: "description", content: description},
    {property: "og:site_name", content: SITE_NAME},
    {property: "og:type", content: "website"},
    {property: "og:title", content: fullTitle},
    {property: "og:description", content: description},
    {property: "og:image", content: image},
    {name: "twitter:card", content: "summary"},
    ...(siteUrl
      ? [
          {property: "og:url", content: canonicalUrl(siteUrl, path)},
          {tagName: "link", rel: "canonical", href: canonicalUrl(siteUrl, path)}
        ]
      : [])
  ];
}
