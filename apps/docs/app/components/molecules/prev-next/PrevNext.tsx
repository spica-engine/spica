import {ArrowLeft, ArrowRight} from "lucide-react";
import {Link} from "react-router";
import type {PageMeta} from "~/content/pages";
import styles from "./PrevNext.module.scss";

interface PrevNextProps {
  previous?: PageMeta;
  next?: PageMeta;
}

export function PrevNext({previous, next}: PrevNextProps) {
  if (!previous && !next) {
    return null;
  }
  return (
    <nav className={styles.nav} aria-label="Pagination">
      {previous ? (
        <Link to={`/${previous.slug}`} className={styles.link} prefetch="intent">
          <span className={styles.direction}>
            <ArrowLeft aria-hidden="true" /> Previous
          </span>
          <span className={styles.title}>{previous.sidebarTitle}</span>
        </Link>
      ) : (
        <span />
      )}
      {next && (
        <Link to={`/${next.slug}`} className={`${styles.link} ${styles.next}`} prefetch="intent">
          <span className={styles.direction}>
            Next <ArrowRight aria-hidden="true" />
          </span>
          <span className={styles.title}>{next.sidebarTitle}</span>
        </Link>
      )}
    </nav>
  );
}
