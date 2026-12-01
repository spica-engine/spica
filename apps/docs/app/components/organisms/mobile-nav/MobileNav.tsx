import {X} from "lucide-react";
import {Dialog} from "radix-ui";
import {Link} from "react-router";
import {navigation, sectionHref} from "~/content/pages";
import {IconButton} from "../../atoms/icon-button/IconButton";
import {Logo} from "../../atoms/logo/Logo";
import {Sidebar} from "../sidebar/Sidebar";
import styles from "./MobileNav.module.scss";

interface MobileNavProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  activeSectionId?: string;
  activeSlug?: string;
}

export function MobileNav({open, onOpenChange, activeSectionId, activeSlug}: MobileNavProps) {
  const activeSection = navigation.find(section => section.id == activeSectionId);
  const close = () => onOpenChange(false);

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className={styles.overlay} />
        <Dialog.Content className={styles.drawer} aria-describedby={undefined}>
          <div className={styles.top}>
            <Dialog.Title asChild>
              <span>
                <Logo label="Docs" />
              </span>
            </Dialog.Title>
            <Dialog.Close asChild>
              <IconButton label="Close navigation">
                <X aria-hidden="true" />
              </IconButton>
            </Dialog.Close>
          </div>
          <nav className={styles.sections} aria-label="Documentation sections">
            {navigation.map(section => (
              <Link
                key={section.id}
                to={sectionHref(section)}
                onClick={close}
                className={
                  section.id == activeSectionId
                    ? `${styles.section} ${styles.active}`
                    : styles.section
                }
              >
                {section.title}
              </Link>
            ))}
          </nav>
          {activeSection && (
            <div className={styles.sidebar}>
              <Sidebar section={activeSection} activeSlug={activeSlug} onNavigate={close} />
            </div>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
