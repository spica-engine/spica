import {ArrowRight, BookOpen} from "lucide-react";
import {Link} from "react-router";
import {CodeBlock} from "../../molecules/code-block/CodeBlock";
import styles from "./Hero.module.scss";

export function Hero() {
  return (
    <section className={styles.hero}>
      <div className={styles.stars} aria-hidden="true" />
      <div className={styles.inner}>
        <div className={styles.copy}>
          <p className={styles.eyebrow}>Spica documentation</p>
          <h1 className={styles.title}>
            Build your backend, <span>skip the boilerplate</span>
          </h1>
          <p className={styles.lead}>
            Spica is an open-source backend engine. Model your data and get REST, GraphQL and
            realtime APIs instantly, run cloud functions, manage identities and policies, store
            files, and give your team a customizable admin panel.
          </p>
          <div className={styles.actions}>
            <Link to="/get-started/quickstart" className={styles.primary}>
              Quickstart <ArrowRight aria-hidden="true" />
            </Link>
            <Link to="/get-started/introduction" className={styles.secondary}>
              <BookOpen aria-hidden="true" /> Read the introduction
            </Link>
          </div>
        </div>
        <div className={styles.terminal}>
          <CodeBlock data-title="Start Spica locally" data-language="bash" className="shiki">
            <code>
              <span className={styles.comment}>
                # Install the CLI (requires Docker and Node.js)
              </span>
              {"\n"}
              <span className={styles.command}>npm install -g @spica/cli</span>
              {"\n\n"}
              <span className={styles.comment}>
                # Start a project with the API, panel and database
              </span>
              {"\n"}
              <span className={styles.command}>spica project start my-app --open</span>
            </code>
          </CodeBlock>
          <img
            className={styles.mark}
            src={`${import.meta.env.BASE_URL}brand/spica-mark-192.png`}
            alt=""
            width={96}
            height={96}
          />
        </div>
      </div>
    </section>
  );
}
