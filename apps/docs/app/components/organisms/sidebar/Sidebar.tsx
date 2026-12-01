import {Link} from "react-router";
import {getPage} from "~/content/pages";
import type {NavSection} from "~/content/navigation";
import styles from "./Sidebar.module.scss";

interface SidebarProps {
  section: NavSection;
  activeSlug?: string;
  onNavigate?: () => void;
}

export function Sidebar({section, activeSlug, onNavigate}: SidebarProps) {
  return (
    <nav className={styles.sidebar} aria-label={`${section.title} navigation`}>
      {section.groups.map(group => (
        <div key={group.title} className={styles.group}>
          <p className={styles.groupTitle}>{group.title}</p>
          <ul className={styles.list}>
            {group.pages.map(slug => {
              const page = getPage(slug);
              if (!page) {
                return null;
              }
              return (
                <li key={slug}>
                  <Link
                    to={`/${slug}`}
                    prefetch="intent"
                    onClick={onNavigate}
                    aria-current={slug == activeSlug ? "page" : undefined}
                    className={slug == activeSlug ? `${styles.link} ${styles.active}` : styles.link}
                  >
                    {page.sidebarTitle}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}
