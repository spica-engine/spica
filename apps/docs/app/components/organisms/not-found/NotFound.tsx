import {Link} from "react-router";
import styles from "./NotFound.module.scss";

interface NotFoundProps {
  title?: string;
  message?: string;
}

export function NotFound({
  title = "Page not found",
  message = "The page you are looking for has moved or never existed."
}: NotFoundProps) {
  return (
    <div className={styles.notFound}>
      <p className={styles.code}>404</p>
      <h1 className={styles.title}>{title}</h1>
      <p className={styles.message}>{message}</p>
      <Link to="/" className={styles.home}>
        Back to the docs home
      </Link>
    </div>
  );
}
