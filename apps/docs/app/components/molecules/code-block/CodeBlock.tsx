import {Check, Copy} from "lucide-react";
import {useRef, type HTMLAttributes} from "react";
import {useClipboard} from "~/hooks/useClipboard";
import styles from "./CodeBlock.module.scss";

const LANGUAGE_LABELS: Record<string, string> = {
  bash: "Terminal",
  shellsession: "Terminal",
  dockerfile: "Dockerfile",
  dotenv: ".env",
  graphql: "GraphQL",
  html: "HTML",
  http: "HTTP",
  javascript: "JavaScript",
  json: "JSON",
  jsx: "JSX",
  text: "Text",
  tsx: "TSX",
  typescript: "TypeScript",
  yaml: "YAML"
};

export interface CodeBlockProps extends HTMLAttributes<HTMLPreElement> {
  "data-title"?: string;
  "data-language"?: string;
  embedded?: boolean;
}

export function CodeBlock({
  "data-title": title,
  "data-language": language = "text",
  embedded = false,
  className,
  children,
  ...props
}: CodeBlockProps) {
  const preRef = useRef<HTMLPreElement>(null);
  const {copied, copy} = useClipboard();

  return (
    <div className={embedded ? styles.embedded : styles.block}>
      {!embedded && (
        <div className={styles.header}>
          <span className={styles.title}>{title ?? LANGUAGE_LABELS[language] ?? language}</span>
        </div>
      )}
      <button
        type="button"
        className={styles.copy}
        aria-label={copied ? "Copied" : "Copy code"}
        title={copied ? "Copied" : "Copy code"}
        onClick={() => copy(preRef.current?.textContent ?? "")}
      >
        {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
      </button>
      <pre ref={preRef} className={`${className ?? ""} ${styles.pre}`} {...props}>
        {children}
      </pre>
    </div>
  );
}
