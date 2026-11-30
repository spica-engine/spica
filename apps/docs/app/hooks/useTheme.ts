import {useSyncExternalStore} from "react";
import {readPreference, setPreference, subscribe, type ThemePreference} from "~/lib/theme";

const serverPreference = (): ThemePreference => "system";

export function useTheme() {
  const preference = useSyncExternalStore(subscribe, readPreference, serverPreference);
  return {preference, setPreference};
}
