import type {ReactNode} from "react";
import styles from "./Steps.module.scss";

export function Steps({children}: {children: ReactNode}) {
  return <ol className={styles.steps}>{children}</ol>;
}

export function Step({title, children}: {title: string; children: ReactNode}) {
  return (
    <li className={styles.step}>
      <p className={styles.title}>{title}</p>
      <div className={styles.body}>{children}</div>
    </li>
  );
}
