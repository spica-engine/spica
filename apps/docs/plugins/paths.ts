import path from "node:path";
import {fileURLToPath} from "node:url";

export const DOCS_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const CONTENT_DIR = path.join(DOCS_ROOT, "content");
