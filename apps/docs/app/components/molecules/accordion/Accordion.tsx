import {ChevronRight} from "lucide-react";
import type {ReactNode} from "react";
import styles from "./Accordion.module.scss";

export function Accordion({title, children}: {title: string; children: ReactNode}) {
  return (
    <details className={styles.accordion}>
      <summary className={styles.summary}>
        <ChevronRight className={styles.chevron} aria-hidden="true" />
        {title}
      </summary>
      <div className={styles.body}>{children}</div>
    </details>
  );
}
