import {createTheme} from "@spica/ui-kit";

/** What the user picked. "system" follows the operating system's light/dark setting. */
export type ThemePreference = "system" | "light" | "dark";
export type ResolvedTheme = "light" | "dark";

const STORAGE_KEY = "themeMode";
const DARK_QUERY = "(prefers-color-scheme: dark)";
const listeners = new Set<() => void>();

export function readThemePreference(): ThemePreference {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return stored === "light" || stored === "dark" ? stored : "system";
  } catch {
    return "system";
  }
}

const systemPrefersDark = () =>
  typeof window !== "undefined" && !!window.matchMedia?.(DARK_QUERY).matches;

export function resolveTheme(preference: ThemePreference = readThemePreference()): ResolvedTheme {
  if (preference === "system") return systemPrefersDark() ? "dark" : "light";
  return preference;
}

function apply() {
  const mode = resolveTheme();
  createTheme({palette: {mode}});
  // Native controls (scrollbars, date/number inputs, autofill) follow the panel theme too.
  document.documentElement.style.colorScheme = mode;
  listeners.forEach(listener => listener());
}

export function setThemePreference(preference: ThemePreference) {
  try {
    if (preference === "system") localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, preference);
  } catch {
    // Storage can be unavailable (private mode); the choice then lasts for this page only.
  }
  apply();
}

/** Subscribe to preference or system changes; returns an unsubscribe function. */
export function onThemeChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

let started = false;

/**
 * Applies the theme before the first render and keeps following the operating system
 * while the preference is "system". Safe to call more than once.
 */
export function initTheme() {
  if (started) return;
  started = true;
  apply();
  const query = window.matchMedia?.(DARK_QUERY);
  const onSystemChange = () => {
    if (readThemePreference() === "system") apply();
  };
  query?.addEventListener?.("change", onSystemChange);
  // Another tab changed the preference.
  window.addEventListener("storage", event => {
    if (event.key === STORAGE_KEY) apply();
  });
}
