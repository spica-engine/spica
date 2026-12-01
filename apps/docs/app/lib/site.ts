export const SPICA_REPOSITORY_URL = "https://github.com/spica-engine/spica";
export const DOCS_SOURCE_URL = `${SPICA_REPOSITORY_URL}/edit/master/apps/docs/content`;
export const SITE_NAME = "Spica Docs";
export const SITE_DESCRIPTION =
  "Developer documentation for Spica, the open-source backend development engine: buckets, cloud functions, identity and access, storage, CLI, devkit and self-hosting.";

export function pageTitle(title?: string) {
  return title ? `${title} · ${SITE_NAME}` : `${SITE_NAME} · Open-source backend engine`;
}
