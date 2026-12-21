import styles from "./Loader.module.scss"

type LoaderProps = {
  /** Centre the spinner in the available area (page-level loading states). */
  fullPage?: boolean;
};

const Loader = ({fullPage = false}: LoaderProps) => {
  const spinner = <div className={styles.loader} role="status" aria-label="Loading" />;
  return fullPage ? <div className={styles.fullPage}>{spinner}</div> : spinner;
};

export default Loader
