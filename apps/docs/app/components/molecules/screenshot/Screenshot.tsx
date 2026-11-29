import styles from "./Screenshot.module.scss";

interface ScreenshotProps {
  src: string;
  alt: string;
  caption?: string;
}

export function Screenshot({src, alt, caption}: ScreenshotProps) {
  const url = src.startsWith("/") ? `${import.meta.env.BASE_URL}${src.slice(1)}` : src;
  return (
    <figure className={styles.figure}>
      <a href={url} target="_blank" rel="noopener noreferrer" className={styles.frame}>
        <img src={url} alt={alt} loading="lazy" decoding="async" />
      </a>
      {caption && <figcaption className={styles.caption}>{caption}</figcaption>}
    </figure>
  );
}
