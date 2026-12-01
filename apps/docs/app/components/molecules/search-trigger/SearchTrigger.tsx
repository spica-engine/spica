import {Search} from "lucide-react";
import {Kbd} from "../../atoms/kbd/Kbd";
import styles from "./SearchTrigger.module.scss";

export function SearchTrigger({onClick}: {onClick: () => void}) {
  return (
    <button
      type="button"
      className={styles.trigger}
      onClick={onClick}
      aria-label="Search documentation"
    >
      <Search className={styles.icon} aria-hidden="true" />
      <span className={styles.placeholder}>Search docs…</span>
      <span className={styles.shortcut} aria-hidden="true">
        <Kbd>⌘</Kbd>
        <Kbd>K</Kbd>
      </span>
    </button>
  );
}
