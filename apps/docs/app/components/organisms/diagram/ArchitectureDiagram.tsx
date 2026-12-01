import styles from "./Diagram.module.scss";

export function ArchitectureDiagram() {
  return (
    <div className={styles.stack} aria-hidden="true">
      <div className={styles.row}>
        <div className={styles.node}>
          <strong>Your apps</strong>
          <span>Web, mobile, services</span>
        </div>
        <div className={styles.node}>
          <strong>Admin panel</strong>
          <span>Content &amp; configuration</span>
        </div>
        <div className={styles.node}>
          <strong>CLI &amp; devkit</strong>
          <span>Automation, CI/CD, tests</span>
        </div>
      </div>
      <div className={styles.arrow}>HTTPS · WebSocket</div>
      <div className={`${styles.row} ${styles.single}`}>
        <div className={`${styles.node} ${styles.muted}`}>
          <strong>Ingress / reverse proxy</strong>
          <span>
            <code>/</code> → panel · <code>/api</code> → API
          </span>
        </div>
      </div>
      <div className={styles.arrow} />
      <div className={`${styles.row} ${styles.single}`}>
        <div className={`${styles.node} ${styles.primary}`}>
          <strong>Spica API</strong>
          <span className={styles.chips}>
            <em>Buckets</em>
            <em>Functions</em>
            <em>Passport</em>
            <em>Storage</em>
            <em>Dashboards</em>
            <em>Webhooks</em>
            <em>Activity</em>
            <em>Config</em>
          </span>
        </div>
      </div>
      <div className={styles.arrow} />
      <div className={styles.row}>
        <div className={styles.node}>
          <strong>Function workers</strong>
          <span>Isolated Node.js processes</span>
        </div>
        <div className={styles.node}>
          <strong>Database</strong>
          <span>MongoDB replica set or PostgreSQL</span>
        </div>
        <div className={styles.node}>
          <strong>Object storage</strong>
          <span>Local disk, Amazon S3 or Google Cloud Storage</span>
        </div>
      </div>
    </div>
  );
}
