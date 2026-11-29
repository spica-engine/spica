import {Info, Lightbulb, OctagonAlert, StickyNote, TriangleAlert} from "lucide-react";
import type {ReactNode} from "react";
import styles from "./Callout.module.scss";

export type CalloutType = "note" | "info" | "tip" | "warning" | "danger";

const ICONS = {
  note: StickyNote,
  info: Info,
  tip: Lightbulb,
  warning: TriangleAlert,
  danger: OctagonAlert
};

const LABELS = {
  note: "Note",
  info: "Info",
  tip: "Tip",
  warning: "Warning",
  danger: "Danger"
};

interface CalloutProps {
  type?: CalloutType;
  title?: string;
  children: ReactNode;
}

export function Callout({type = "note", title, children}: CalloutProps) {
  const Icon = ICONS[type] ?? StickyNote;
  return (
    <aside className={`${styles.callout} ${styles[type]}`} aria-label={LABELS[type]}>
      <Icon className={styles.icon} aria-hidden="true" />
      <div className={styles.body}>
        {title && <p className={styles.title}>{title}</p>}
        {children}
      </div>
    </aside>
  );
}
