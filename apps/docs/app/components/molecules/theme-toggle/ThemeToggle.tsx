import {Check, Monitor, Moon, Sun} from "lucide-react";
import {DropdownMenu} from "radix-ui";
import {useTheme} from "~/hooks/useTheme";
import {THEME_PREFERENCES, type ThemePreference} from "~/lib/theme";
import {IconButton} from "../../atoms/icon-button/IconButton";
import styles from "./ThemeToggle.module.scss";

const OPTIONS: Record<ThemePreference, {label: string; Icon: typeof Sun}> = {
  light: {label: "Light", Icon: Sun},
  dark: {label: "Dark", Icon: Moon},
  system: {label: "System", Icon: Monitor}
};

export function ThemeToggle() {
  const {preference, setPreference} = useTheme();

  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <IconButton label="Change theme">
          <Sun className={styles.sun} aria-hidden="true" />
          <Moon className={styles.moon} aria-hidden="true" />
        </IconButton>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content className={styles.menu} align="end" sideOffset={6}>
          <DropdownMenu.RadioGroup
            value={preference}
            onValueChange={value => setPreference(value as ThemePreference)}
          >
            {THEME_PREFERENCES.map(option => {
              const {label, Icon} = OPTIONS[option];
              return (
                <DropdownMenu.RadioItem key={option} value={option} className={styles.item}>
                  <Icon aria-hidden="true" />
                  {label}
                  <DropdownMenu.ItemIndicator className={styles.indicator}>
                    <Check aria-hidden="true" />
                  </DropdownMenu.ItemIndicator>
                </DropdownMenu.RadioItem>
              );
            })}
          </DropdownMenu.RadioGroup>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
