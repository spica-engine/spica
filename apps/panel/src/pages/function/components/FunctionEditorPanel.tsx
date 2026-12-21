import CodeEditor, {type CodeEditorApi, type EditorDiagnostic} from "./CodeEditor";
import styles from "./FunctionEditorPanel.module.scss";

export type SaveFeedback =
  | {kind: "syntax"; diagnostics: EditorDiagnostic[]}
  | {kind: "build"; diagnostics: EditorDiagnostic[]}
  | {kind: "error"; message: string};

type FunctionEditorPanelProps = {
  code: string;
  language: "javascript" | "typescript";
  onChange: (value: string) => void;
  onSave: () => void;
  functionId: string;
  extraLibs: Record<string, string>;
  apiRef: {current: CodeEditorApi | null};
  isIndexMissing: boolean;
  feedback: SaveFeedback | null;
  onDismissFeedback: () => void;
};

const FEEDBACK_TITLE: Record<SaveFeedback["kind"], string> = {
  syntax: "Not saved: fix the syntax errors first",
  build: "Build failed: the function will not run until these errors are fixed",
  error: "Save failed"
};

const FunctionEditorPanel = ({
  code,
  language,
  onChange,
  onSave,
  functionId,
  extraLibs,
  apiRef,
  isIndexMissing,
  feedback,
  onDismissFeedback,
}: FunctionEditorPanelProps) => {
  return (
    <div className={styles.wrapper}>
      {isIndexMissing && (
        <div className={styles.notice} role="status">
          <strong>No index yet.</strong> This function has no saved code. Write the handler below and save to create
          it.
        </div>
      )}
      {feedback && (
        <div className={styles.feedback} role="alert">
          <div className={styles.feedbackHeader}>
            <strong>{FEEDBACK_TITLE[feedback.kind]}</strong>
            <button type="button" className={styles.dismiss} onClick={onDismissFeedback} aria-label="Dismiss">
              ×
            </button>
          </div>
          {feedback.kind === "error" ? (
            <div className={styles.feedbackMessage}>{feedback.message}</div>
          ) : (
            <ul className={styles.diagnostics}>
              {feedback.diagnostics.slice(0, 20).map((diagnostic, index) => (
                <li key={index}>
                  <button
                    type="button"
                    className={styles.diagnostic}
                    onClick={() => apiRef.current?.revealPosition(diagnostic.line, diagnostic.column)}
                  >
                    <span className={styles.location}>
                      {diagnostic.line}:{diagnostic.column}
                    </span>
                    {diagnostic.message}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <div className={styles.editor}>
        <CodeEditor
          value={code}
          language={language}
          onChange={onChange}
          onSave={onSave}
          functionId={functionId}
          extraLibs={extraLibs}
          apiRef={apiRef}
        />
      </div>
    </div>
  );
};

export default FunctionEditorPanel;
