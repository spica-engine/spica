import React from "react";
import {Button} from "@spica/ui-kit";
import styles from "./Cells.module.scss";

export const EditorFooter: React.FC<{
  hint?: React.ReactNode;
  error?: string | null;
  saveDisabled?: boolean;
  onSave: () => void;
  onCancel: () => void;
}> = ({hint, error, saveDisabled, onSave, onCancel}) => (
  <div className={styles.editorFooter}>
    <span className={error ? styles.editorError : styles.editorHint}>{error ?? hint}</span>
    <div className={styles.editorActions}>
      <Button variant="filled" onClick={onCancel}>
        Cancel
      </Button>
      <Button variant="solid" onClick={onSave} disabled={saveDisabled}>
        Save
      </Button>
    </div>
  </div>
);

export function escapeCancels(onCancel: () => void, onSave?: () => void) {
  return (event: React.KeyboardEvent) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      onCancel();
      return;
    }
    if (onSave && event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      event.stopPropagation();
      onSave();
    }
  };
}
