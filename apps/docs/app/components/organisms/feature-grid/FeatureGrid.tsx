import type {LucideIcon} from "lucide-react";
import {Link} from "react-router";
import styles from "./FeatureGrid.module.scss";

export interface Feature {
  title: string;
  description: string;
  href: string;
  icon: LucideIcon;
}

interface FeatureGridProps {
  title: string;
  subtitle?: string;
  features: Feature[];
  columns?: 3 | 4;
}

export function FeatureGrid({title, subtitle, features, columns = 4}: FeatureGridProps) {
  return (
    <section className={styles.section}>
      <div className={styles.heading}>
        <h2 className={styles.title}>{title}</h2>
        {subtitle && <p className={styles.subtitle}>{subtitle}</p>}
      </div>
      <div className={`${styles.grid} ${columns == 3 ? styles.three : styles.four}`}>
        {features.map(({title, description, href, icon: Icon}) => (
          <Link key={href} to={href} className={styles.card} prefetch="intent">
            <span className={styles.icon}>
              <Icon aria-hidden="true" />
            </span>
            <span className={styles.cardTitle}>{title}</span>
            <span className={styles.description}>{description}</span>
          </Link>
        ))}
      </div>
    </section>
  );
}
