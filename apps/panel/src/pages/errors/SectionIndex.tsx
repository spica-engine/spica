import styles from "./ErrorPage.module.scss";

type SectionIndexProps = {
  title: string;
  message: string;
};

/** Shown on a section root (e.g. /function) before an item is picked from the sidebar. */
const SectionIndex = ({title, message}: SectionIndexProps) => (
  <div className={styles.page}>
    <div className={styles.title}>{title}</div>
    <div className={styles.message}>{message}</div>
  </div>
);

export default SectionIndex;
