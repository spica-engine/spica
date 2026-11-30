import styles from "./Logo.module.scss";

interface LogoProps {
  label?: string;
}

export function Logo({label}: LogoProps) {
  return (
    <span className={styles.logo}>
      <img
        className={styles.mark}
        src={`${import.meta.env.BASE_URL}brand/spica-mark-64.png`}
        alt=""
        width={28}
        height={28}
      />
      <span className={styles.wordmark}>Spica</span>
      {label && <span className={styles.label}>{label}</span>}
    </span>
  );
}
