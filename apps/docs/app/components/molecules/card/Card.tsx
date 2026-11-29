import {ArrowRight} from "lucide-react";
import type {ReactNode} from "react";
import {SmartLink} from "../../atoms/smart-link/SmartLink";
import styles from "./Card.module.scss";

export function CardGroup({cols = "2", children}: {cols?: "2" | "3"; children: ReactNode}) {
  return <div className={`${styles.group} ${cols == "3" ? styles.three : ""}`}>{children}</div>;
}

export function Card({title, href, children}: {title: string; href: string; children?: ReactNode}) {
  return (
    <SmartLink href={href} className={styles.card}>
      <span className={styles.title}>
        {title}
        <ArrowRight className={styles.arrow} aria-hidden="true" />
      </span>
      {children && <div className={styles.description}>{children}</div>}
    </SmartLink>
  );
}
