import {Link} from "react-router";
import {navigation, sectionHref} from "~/content/pages";
import {SPICA_REPOSITORY_URL} from "~/lib/site";
import {Logo} from "../../atoms/logo/Logo";
import styles from "./Footer.module.scss";

const COMMUNITY_LINKS = [
  {label: "GitHub", href: SPICA_REPOSITORY_URL},
  {label: "Changelog", href: `${SPICA_REPOSITORY_URL}/blob/master/CHANGELOG.md`},
  {label: "Contributing", href: `${SPICA_REPOSITORY_URL}/blob/master/CONTRIBUTING.md`},
  {label: "Discord", href: "https://discord.gg/fBtzBEaxKJ"}
];

export function Footer() {
  return (
    <footer className={styles.footer}>
      <div className={styles.inner}>
        <div className={styles.brand}>
          <Logo />
          <p className={styles.tagline}>
            Open-source backend development engine. Licensed under AGPL-3.0.
          </p>
        </div>
        <nav className={styles.column} aria-label="Documentation">
          <p className={styles.heading}>Documentation</p>
          {navigation.map(section => (
            <Link key={section.id} to={sectionHref(section)} className={styles.link}>
              {section.title}
            </Link>
          ))}
        </nav>
        <nav className={styles.column} aria-label="Community">
          <p className={styles.heading}>Community</p>
          {COMMUNITY_LINKS.map(link => (
            <a
              key={link.href}
              href={link.href}
              target="_blank"
              rel="noopener noreferrer"
              className={styles.link}
            >
              {link.label}
            </a>
          ))}
        </nav>
        <nav className={styles.column} aria-label="For AI agents">
          <p className={styles.heading}>For AI agents</p>
          <a href={`${import.meta.env.BASE_URL}llms.txt`} className={styles.link}>
            llms.txt
          </a>
          <a href={`${import.meta.env.BASE_URL}llms-full.txt`} className={styles.link}>
            llms-full.txt
          </a>
        </nav>
      </div>
    </footer>
  );
}
