import type {ReactNode} from "react";
import styles from "./FieldShell.module.scss";

export interface FieldShellProps {
  label?: string;
  description?: string;
  htmlFor?: string;
  required?: boolean;
  actions?: ReactNode;
  className?: string;
  children: ReactNode;
}

const FieldShell = ({
  label,
  description,
  htmlFor,
  required,
  actions,
  className,
  children
}: FieldShellProps) => (
  <div className={`${styles.fieldShell} ${className ?? ""}`}>
    {(label || actions) && (
      <div className={styles.head}>
        {label && (
          <label className={styles.label} htmlFor={htmlFor}>
            {label}
            {required && <span className={styles.required} aria-hidden="true">*</span>}
          </label>
        )}
        {actions && <div className={styles.actions}>{actions}</div>}
      </div>
    )}
    {description && <div className={styles.description}>{description}</div>}
    <div className={styles.control}>{children}</div>
  </div>
);

export default FieldShell;
