import styles from "./Diagram.module.scss";

export function ResourcesAsCodeDiagram() {
  return (
    <div className={styles.flow} aria-hidden="true">
      <div className={styles.node}>
        <strong>Spica instance</strong>
        <span>Buckets, functions, policies, env vars, secrets</span>
      </div>
      <div className={styles.flowArrows}>
        <span>
          <code>spica fetch</code> →
        </span>
        <span>
          ← <code>spica plan</code> / <code>spica apply</code>
        </span>
        <span>
          ← <code>spica dev</code> (watch)
        </span>
      </div>
      <div className={styles.node}>
        <strong>Project folder</strong>
        <span>YAML + function code, versioned in git</span>
      </div>
    </div>
  );
}
