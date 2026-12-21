import styles from "./EntityDrawer.module.scss";

type EntityDrawerHeaderProps = {
  title: string;
  subtitle?: string;
  onClose: () => void;
};

const EntityDrawerHeader = ({title, subtitle, onClose}: EntityDrawerHeaderProps) => (
  <div className={styles.drawerHeader}>
    <div className={styles.drawerHeaderInfo}>
      <div className={styles.drawerTitle}>{title}</div>
      {subtitle && (
        <div className={styles.drawerSubtitle} title={subtitle}>
          {subtitle}
        </div>
      )}
    </div>
    <button type="button" className={styles.drawerClose} onClick={onClose} aria-label="Close" title="Close">
      <svg width="13" height="13" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.2} aria-hidden="true">
        <line x1="18" y1="6" x2="6" y2="18" />
        <line x1="6" y1="6" x2="18" y2="18" />
      </svg>
    </button>
  </div>
);

export default EntityDrawerHeader;
