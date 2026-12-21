export const NODE_RUNTIME_TYPES = `
interface Console {
  log(...data: any[]): void;
  info(...data: any[]): void;
  warn(...data: any[]): void;
  error(...data: any[]): void;
  debug(...data: any[]): void;
  trace(...data: any[]): void;
  table(data: any, columns?: string[]): void;
  time(label?: string): void;
  timeEnd(label?: string): void;
  dir(item?: any, options?: any): void;
}
declare var console: Console;

interface NodeTimeout { ref(): this; unref(): this; hasRef(): boolean; refresh(): this; }
declare function setTimeout(callback: (...args: any[]) => void, ms?: number, ...args: any[]): NodeTimeout;
declare function clearTimeout(timeout: NodeTimeout | string | number | undefined): void;
declare function setInterval(callback: (...args: any[]) => void, ms?: number, ...args: any[]): NodeTimeout;
declare function clearInterval(timeout: NodeTimeout | string | number | undefined): void;
declare function setImmediate(callback: (...args: any[]) => void, ...args: any[]): unknown;
declare function queueMicrotask(callback: () => void): void;
declare function structuredClone<T>(value: T): T;

interface ProcessEnv { [key: string]: string | undefined; }
declare var process: {
  env: ProcessEnv;
  argv: string[];
  pid: number;
  platform: string;
  version: string;
  versions: Record<string, string>;
  cwd(): string;
  exit(code?: number): never;
  uptime(): number;
  hrtime: { (time?: [number, number]): [number, number]; bigint(): bigint };
  memoryUsage(): { rss: number; heapTotal: number; heapUsed: number; external: number };
  nextTick(callback: (...args: any[]) => void, ...args: any[]): void;
  on(event: string, listener: (...args: any[]) => void): any;
};

declare class Buffer extends Uint8Array {
  static from(data: string | ArrayBuffer | ArrayLike<number>, encoding?: string): Buffer;
  static alloc(size: number, fill?: string | number): Buffer;
  static isBuffer(obj: any): obj is Buffer;
  static concat(list: readonly Uint8Array[], totalLength?: number): Buffer;
  static byteLength(value: string | ArrayBuffer, encoding?: string): number;
  toString(encoding?: string, start?: number, end?: number): string;
  toJSON(): { type: "Buffer"; data: number[] };
  equals(other: Uint8Array): boolean;
  write(value: string, offset?: number, encoding?: string): number;
}

declare var global: typeof globalThis;
declare var __dirname: string;
declare var __filename: string;
declare var require: { (id: string): any; resolve(id: string): string };
declare var module: { exports: any; require(id: string): any; id: string; filename: string };
declare var exports: any;

declare class URL {
  constructor(input: string, base?: string | URL);
  hash: string; host: string; hostname: string; href: string; origin: string;
  password: string; pathname: string; port: string; protocol: string; search: string;
  readonly searchParams: URLSearchParams; username: string;
  toString(): string; toJSON(): string;
}
declare class URLSearchParams {
  constructor(init?: string | Record<string, string> | [string, string][]);
  append(name: string, value: string): void;
  delete(name: string): void;
  get(name: string): string | null;
  getAll(name: string): string[];
  has(name: string): boolean;
  set(name: string, value: string): void;
  toString(): string;
  forEach(callback: (value: string, key: string) => void): void;
}
declare class TextEncoder { encode(input?: string): Uint8Array; }
declare class TextDecoder { constructor(label?: string); decode(input?: ArrayBufferView | ArrayBuffer): string; }
declare class AbortController { readonly signal: AbortSignal; abort(reason?: any): void; }
interface AbortSignal { readonly aborted: boolean; readonly reason: any; }

interface FetchResponse {
  readonly ok: boolean;
  readonly status: number;
  readonly statusText: string;
  readonly headers: { get(name: string): string | null; has(name: string): boolean };
  json(): Promise<any>;
  text(): Promise<string>;
  arrayBuffer(): Promise<ArrayBuffer>;
}
declare function fetch(
  input: string | URL,
  init?: { method?: string; headers?: Record<string, string>; body?: any; signal?: AbortSignal }
): Promise<FetchResponse>;
`;
