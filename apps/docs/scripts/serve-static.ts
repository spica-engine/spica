import fs from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import {fileURLToPath} from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../build/client");
const PORT = Number(process.env.PORT ?? 4401);

const CONTENT_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".data": "text/x-script; charset=utf-8",
  ".png": "image/png",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2"
};

async function isFile(file: string) {
  return fs.stat(file).then(
    stat => stat.isFile(),
    () => false
  );
}

async function resolve(urlPath: string): Promise<{file: string; status: number}> {
  const clean = path
    .normalize(decodeURIComponent(urlPath.split("?")[0]))
    .replace(/^(\.\.[/\\])+/, "");
  const candidates = [path.join(ROOT, clean), path.join(ROOT, clean, "index.html")];
  for (const candidate of candidates) {
    if (candidate.startsWith(ROOT) && (await isFile(candidate))) {
      return {file: candidate, status: 200};
    }
  }
  return {file: path.join(ROOT, "__spa-fallback.html"), status: 404};
}

http
  .createServer(async (request, response) => {
    const {file, status} = await resolve(request.url ?? "/");
    response.writeHead(status, {
      "Content-Type": CONTENT_TYPES[path.extname(file)] ?? "application/octet-stream"
    });
    response.end(await fs.readFile(file));
  })
  .listen(PORT, () => console.log(`Serving ${ROOT} on http://localhost:${PORT}`));
