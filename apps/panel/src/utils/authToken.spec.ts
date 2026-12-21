import {describe, it, expect, beforeEach, afterEach} from "@jest/globals";
import {
  decodeToken,
  getStoredToken,
  normalizeToken,
  removeStoredToken,
  storeToken,
  TOKEN_STORAGE_KEY
} from "./authToken";
import {DEFAULT_KEY_FIELD as KEY} from "./recordKey";

const base64url = (value: object) =>
  Buffer.from(JSON.stringify(value)).toString("base64").replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");

const jwt = (payload: object) => `${base64url({alg: "HS256", typ: "JWT"})}.${base64url(payload)}.signature`;

describe("authToken", () => {
  let store: Record<string, string>;

  beforeEach(() => {
    store = {};
    (globalThis as any).window = {
      localStorage: {
        getItem: (key: string) => (key in store ? store[key] : null),
        setItem: (key: string, value: string) => {
          store[key] = value;
        },
        removeItem: (key: string) => {
          delete store[key];
        }
      }
    };
  });

  afterEach(() => {
    delete (globalThis as any).window;
  });

  it("stores the token raw, not JSON encoded", () => {
    storeToken("abc.def.ghi");
    expect(store[TOKEN_STORAGE_KEY]).toBe("abc.def.ghi");
    expect(getStoredToken()).toBe("abc.def.ghi");
  });

  it("reads a legacy JSON encoded token", () => {
    store[TOKEN_STORAGE_KEY] = JSON.stringify("abc.def.ghi");
    expect(getStoredToken()).toBe("abc.def.ghi");
  });

  it("treats empty and placeholder values as no token", () => {
    expect(normalizeToken("")).toBeNull();
    expect(normalizeToken("  ")).toBeNull();
    expect(normalizeToken("null")).toBeNull();
    expect(normalizeToken('"')).toBeNull();
    expect(normalizeToken(undefined)).toBeNull();
  });

  it("removes the token", () => {
    storeToken("abc");
    removeStoredToken();
    expect(getStoredToken()).toBeNull();
  });

  it("returns null without a browser storage", () => {
    delete (globalThis as any).window;
    expect(getStoredToken()).toBeNull();
    expect(() => storeToken("abc")).not.toThrow();
  });

  it("decodes a JWT and tolerates garbage", () => {
    expect(decodeToken(jwt({[KEY]: "1", identifier: "spica"}))).toMatchObject({
      [KEY]: "1",
      identifier: "spica"
    });
    expect(decodeToken("not-a-jwt")).toBeNull();
    expect(decodeToken(null)).toBeNull();
  });
});
