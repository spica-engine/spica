import React from "react";
import type { CellRendererProps } from "../types";
import { Popover } from "@spica/ui-kit";
import { useCellState } from "../useCellSelection";
import { useDraftEditor } from "./useDraftEditor";
import { EditorFooter, escapeCancels } from "./EditorFooter";
import { singleLine, emptyCellLabel} from "./cellDisplay";
import styles from "./Cells.module.scss";

const cx = (...classes: (string | false | undefined)[]) => classes.filter(Boolean).join(" ");

const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);

export const TextareaCell: React.FC<CellRendererProps> = React.memo(
  ({ value, onChange, propertyKey, rowId }) => {
    const text = value != null ? String(value) : "";
    const { isSelected, isEditing, editSeed, select, requestEdit, exitEdit } = useCellState(
      rowId,
      propertyKey
    );

    const { draft, setDraft, save, cancel } = useDraftEditor<string>(
      isEditing,
      () => (editSeed != null ? `${text}${editSeed}` : text),
      next => {
        if (next !== text) onChange(next);
      },
      exitEdit
    );

    return (
      <div className={styles.textareaCellContainer}>
        <Popover
          open={isEditing}
          onClose={() => save()}
          content={
            <div
              className={styles.textareaEditor}
              onClick={(e) => e.stopPropagation()}
              onKeyDown={escapeCancels(cancel, save)}
            >
              <textarea
                className={styles.textareaEdit}
                value={draft}
                autoFocus
                onFocus={(e) => {
                  const len = e.currentTarget.value.length;
                  e.currentTarget.setSelectionRange(len, len);
                }}
                onChange={(e) => setDraft(e.target.value)}
              />
              <EditorFooter
                hint={`Enter for a new line · ${isMac ? "⌘" : "Ctrl"}+Enter to save · Esc to cancel`}
                onSave={save}
                onCancel={cancel}
              />
            </div>
          }
          contentProps={{ className: styles.textAreaContent }}
          containerProps={{
            dimensionX: "fill",
            dimensionY: "fill",
            className: styles.cellShellContainer,
          }}
          childrenProps={{dimensionX: "fill", dimensionY: "fill", ...emptyCellLabel(value, propertyKey)}}
        >
          <span
            className={cx(styles.readDisplay, isSelected && styles.cellSelected)}
            title={text || undefined}
            onClick={(e) => {
              e.stopPropagation();
              isSelected ? requestEdit() : select();
            }}
            onDoubleClick={(e) => {
              e.stopPropagation();
              requestEdit();
            }}
          >
            <span className={styles.cellText}>{singleLine(text)}</span>
          </span>
        </Popover>
      </div>
    );
  }
);

TextareaCell.displayName = "TextareaCell";
