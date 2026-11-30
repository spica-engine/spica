import type {PageHeading} from "../../../../plugins/content-pipeline";
import {useScrollSpy} from "~/hooks/useScrollSpy";
import styles from "./TableOfContents.module.scss";

export function TableOfContents({headings}: {headings: PageHeading[]}) {
  const active = useScrollSpy(headings.map(heading => heading.id));

  if (headings.length < 2) {
    return null;
  }

  return (
    <nav className={styles.toc} aria-label="On this page">
      <p className={styles.title}>On this page</p>
      <ul className={styles.list}>
        {headings.map(heading => (
          <li key={heading.id}>
            <a
              href={`#${heading.id}`}
              className={`${styles.link} ${heading.depth == 3 ? styles.nested : ""} ${
                active == heading.id ? styles.active : ""
              }`}
              aria-current={active == heading.id ? "location" : undefined}
            >
              {heading.text}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
