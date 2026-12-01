export function markdownPath(slug: string) {
  return `${import.meta.env.BASE_URL}${slug}.md`;
}

export function absoluteUrl(path: string) {
  return new URL(path, window.location.origin).toString();
}

export function absolutizeMarkdownLinks(markdown: string, origin: string, basePath: string) {
  const prefix = `${origin}${basePath.replace(/\/$/, "")}`;
  return markdown.replace(/(\]\()\/(?!\/)/g, `$1${prefix}/`);
}

export async function fetchPageMarkdown(slug: string) {
  const response = await fetch(markdownPath(slug));
  if (!response.ok) {
    throw new Error(`Could not load the Markdown version of /${slug} (${response.status}).`);
  }
  return absolutizeMarkdownLinks(
    await response.text(),
    window.location.origin,
    import.meta.env.BASE_URL
  );
}
