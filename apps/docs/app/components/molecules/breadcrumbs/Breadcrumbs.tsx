import {ChevronRight} from "lucide-react";
import {Fragment} from "react";
import styles from "./Breadcrumbs.module.scss";

export function Breadcrumbs({items}: {items: string[]}) {
  const unique = items.filter((item, index) => item && items.indexOf(item) == index);
  if (!unique.length) {
    return null;
  }
  return (
    <nav aria-label="Breadcrumb" className={styles.breadcrumbs}>
      {unique.map((item, index) => (
        <Fragment key={item}>
          {index > 0 && <ChevronRight className={styles.separator} aria-hidden="true" />}
          <span>{item}</span>
        </Fragment>
      ))}
    </nav>
  );
}
