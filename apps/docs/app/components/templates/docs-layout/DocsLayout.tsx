import type {ReactNode} from "react";
import type {NavSection} from "~/content/navigation";
import {Footer} from "../../organisms/footer/Footer";
import {Header} from "../../organisms/header/Header";
import {Sidebar} from "../../organisms/sidebar/Sidebar";
import styles from "./DocsLayout.module.scss";

interface DocsLayoutProps {
  section?: NavSection;
  activeSlug?: string;
  aside?: ReactNode;
  children: ReactNode;
}

export function DocsLayout({section, activeSlug, aside, children}: DocsLayoutProps) {
  return (
    <>
      <Header activeSectionId={section?.id} activeSlug={activeSlug} />
      <div className={styles.layout}>
        <aside className={styles.sidebar}>
          {section && <Sidebar section={section} activeSlug={activeSlug} />}
        </aside>
        <main id="main-content" className={styles.main}>
          {children}
        </main>
        <aside className={styles.aside}>{aside}</aside>
      </div>
      <Footer />
    </>
  );
}
