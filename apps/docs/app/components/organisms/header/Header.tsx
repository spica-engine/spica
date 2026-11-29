import {Menu} from "lucide-react";
import {useCallback, useState} from "react";
import {Link} from "react-router";
import {navigation, sectionHref} from "~/content/pages";
import {SPICA_REPOSITORY_URL} from "~/lib/site";
import {GithubIcon} from "../../atoms/github-icon/GithubIcon";
import {IconButton} from "../../atoms/icon-button/IconButton";
import {Logo} from "../../atoms/logo/Logo";
import {SearchTrigger} from "../../molecules/search-trigger/SearchTrigger";
import {ThemeToggle} from "../../molecules/theme-toggle/ThemeToggle";
import {MobileNav} from "../mobile-nav/MobileNav";
import {SearchDialog, useSearchShortcut} from "../search-dialog/SearchDialog";
import styles from "./Header.module.scss";

interface HeaderProps {
  activeSectionId?: string;
  activeSlug?: string;
}

export function Header({activeSectionId, activeSlug}: HeaderProps) {
  const [searchOpen, setSearchOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const openSearch = useCallback(() => setSearchOpen(true), []);
  useSearchShortcut(openSearch);

  return (
    <header className={styles.header}>
      <div className={styles.bar}>
        <div className={styles.start}>
          <IconButton
            label="Open navigation"
            className={styles.menuButton}
            onClick={() => setMenuOpen(true)}
          >
            <Menu aria-hidden="true" />
          </IconButton>
          <Link to="/" className={styles.home} aria-label="Spica documentation home">
            <Logo label="Docs" />
          </Link>
        </div>
        <div className={styles.search}>
          <SearchTrigger onClick={openSearch} />
        </div>
        <div className={styles.end}>
          <ThemeToggle />
          <a
            href={SPICA_REPOSITORY_URL}
            target="_blank"
            rel="noopener noreferrer"
            className={styles.github}
            aria-label="Spica on GitHub"
            title="Spica on GitHub"
          >
            <GithubIcon />
          </a>
        </div>
      </div>
      <nav className={styles.tabs} aria-label="Documentation sections">
        {navigation.map(section => (
          <Link
            key={section.id}
            to={sectionHref(section)}
            prefetch="intent"
            className={
              section.id == activeSectionId ? `${styles.tab} ${styles.activeTab}` : styles.tab
            }
            aria-current={section.id == activeSectionId ? "true" : undefined}
          >
            {section.title}
          </Link>
        ))}
      </nav>
      <SearchDialog open={searchOpen} onOpenChange={setSearchOpen} />
      <MobileNav
        open={menuOpen}
        onOpenChange={setMenuOpen}
        activeSectionId={activeSectionId}
        activeSlug={activeSlug}
      />
    </header>
  );
}
