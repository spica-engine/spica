import fs from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../build/client");
const BASE = (process.env.DOCS_BASE_PATH || "/").replace(/\/?$/, "/");

interface Page {
  file: string;
  route: string;
  ids: Set<string>;
  links: string[];
}

function htmlFiles(dir: string): string[] {
  return fs.readdirSync(dir, {withFileTypes: true}).flatMap(entry => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      return htmlFiles(full);
    }
    return entry.name == "index.html" ? [full] : [];
  });
}

function routeOf(file: string) {
  const relative = path.relative(ROOT, path.dirname(file)).split(path.sep).join("/");
  return relative ? `/${relative}` : "/";
}

function readPage(file: string): Page {
  const html = fs.readFileSync(file, "utf8");
  const main = /<main[\s\S]*<\/main>/.exec(html)?.[0] ?? html;
  return {
    file,
    route: routeOf(file),
    ids: new Set([...html.matchAll(/\sid="([^"]+)"/g)].map(match => match[1])),
    links: [...main.matchAll(/\shref="([^"]+)"/g)].map(match => match[1].replace(/&amp;/g, "&"))
  };
}

function resolveTarget(href: string, from: string) {
  const [pathPart, hash = ""] = href.split("#");
  let target = pathPart || from;
  if (target.startsWith(BASE)) {
    target = `/${target.slice(BASE.length)}`;
  }
  return {target: target.replace(/\/+$/, "") || "/", hash: decodeURIComponent(hash)};
}

function existsAsFile(target: string) {
  const candidate = path.join(ROOT, target);
  return fs.existsSync(candidate) && fs.statSync(candidate).isFile();
}

if (!fs.existsSync(ROOT)) {
  console.error(`No build found at ${ROOT}. Run the build first.`);
  process.exit(1);
}

const pages = htmlFiles(ROOT).map(readPage);
const byRoute = new Map(pages.map(page => [page.route, page]));
const problems: string[] = [];

for (const page of pages) {
  for (const href of page.links) {
    if (/^[a-z][a-z0-9+.-]*:/i.test(href) || href.startsWith("//")) {
      continue;
    }
    const {target, hash} = resolveTarget(href, page.route);
    if (existsAsFile(target)) {
      continue;
    }
    const destination = byRoute.get(target);
    if (!destination) {
      problems.push(`${page.route}: broken link ${href}`);
    } else if (hash && !destination.ids.has(hash)) {
      problems.push(`${page.route}: missing anchor ${href}`);
    }
  }
  const markdown = path.join(ROOT, `${page.route}.md`);
  if (page.route != "/" && !fs.existsSync(markdown)) {
    problems.push(`${page.route}: no Markdown version at ${page.route}.md`);
  }
}

if (problems.length) {
  console.error(problems.join("\n"));
  console.error(`\n${problems.length} problem(s) in ${pages.length} pages.`);
  process.exit(1);
}

console.log(
  `Checked ${pages.length} pages: all internal links, anchors and Markdown versions resolve.`
);
