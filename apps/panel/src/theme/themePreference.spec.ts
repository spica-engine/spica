import {describe, it, expect, beforeEach, jest} from "@jest/globals";

const createTheme = jest.fn();
jest.mock("@spica/ui-kit", () => ({createTheme: (...args: unknown[]) => createTheme(...args)}), {virtual: true});

let systemDark = false;
const store = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => store.set(k, v),
  removeItem: (k: string) => store.delete(k)
};
(globalThis as any).window = {
  matchMedia: () => ({matches: systemDark, addEventListener: () => {}}),
  addEventListener: () => {}
};
(globalThis as any).document = {documentElement: {style: {}}};

// eslint-disable-next-line @typescript-eslint/no-var-requires
const theme = require("./themePreference") as typeof import("./themePreference");

describe("theme preference", () => {
  beforeEach(() => {
    store.clear();
    createTheme.mockClear();
    systemDark = false;
  });

  it("follows the operating system when nothing was chosen", () => {
    expect(theme.readThemePreference()).toBe("system");
    systemDark = true;
    expect(theme.resolveTheme()).toBe("dark");
    systemDark = false;
    expect(theme.resolveTheme()).toBe("light");
  });

  it("lets an explicit choice override the system", () => {
    systemDark = true;
    theme.setThemePreference("light");
    expect(theme.readThemePreference()).toBe("light");
    expect(theme.resolveTheme()).toBe("light");
    expect(createTheme).toHaveBeenLastCalledWith({palette: {mode: "light"}});
  });

  it("forgets the choice when going back to system", () => {
    theme.setThemePreference("dark");
    theme.setThemePreference("system");
    expect(store.has("themeMode")).toBe(false);
    expect(theme.readThemePreference()).toBe("system");
  });

  it("ignores unknown stored values", () => {
    store.set("themeMode", "purple");
    expect(theme.readThemePreference()).toBe("system");
  });
});
