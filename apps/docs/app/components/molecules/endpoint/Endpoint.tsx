import styles from "./Endpoint.module.scss";

interface EndpointProps {
  method: string;
  path: string;
}

export function Endpoint({method, path}: EndpointProps) {
  const verb = method.toUpperCase();
  return (
    <div className={styles.endpoint}>
      <span className={`${styles.method} ${styles[verb.toLowerCase()] ?? ""}`}>{verb}</span>
      <code className={styles.path}>{path}</code>
    </div>
  );
}
