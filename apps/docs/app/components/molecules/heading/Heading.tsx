import {Link2} from "lucide-react";
import type {HTMLAttributes} from "react";
import styles from "./Heading.module.scss";

interface HeadingProps extends HTMLAttributes<HTMLHeadingElement> {
  level: 2 | 3 | 4;
}

export function Heading({level, id, children, ...props}: HeadingProps) {
  const Tag = `h${level}` as const;
  return (
    <Tag id={id} className={styles.heading} {...props}>
      {children}
      {id && (
        <a href={`#${id}`} className={styles.anchor} aria-label="Link to this section">
          <Link2 aria-hidden="true" />
        </a>
      )}
    </Tag>
  );
}
