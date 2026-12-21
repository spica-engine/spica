import React from "react";
import {Popover} from "@spica/ui-kit";
import type {CellRendererProps} from "../types";
import {useCellState} from "../useCellSelection";
import {useDraftEditor} from "./useDraftEditor";
import {EditorFooter, escapeCancels} from "./EditorFooter";
import {normalizeHexColor, toSixDigitHex, emptyCellLabel} from "./cellDisplay";
import styles from "./Cells.module.scss";

const cx = (...classes: (string | false | undefined)[]) => classes.filter(Boolean).join(" ");

export const ColorCell: React.FC<CellRendererProps> = ({value, onChange, propertyKey, rowId}) => {
  const {isSelected, isEditing, select, requestEdit, exitEdit} = useCellState(rowId, propertyKey);

  const hex = normalizeHexColor(value);
  const raw = typeof value === "string" ? value : hex ?? "";

  const {draft, setDraft, save, cancel} = useDraftEditor<string>(
    isEditing,
    () => hex ?? raw,
    next => {
      const trimmed = next.trim();
      if (trimmed === "") {
        if (raw !== "") onChange(null);
        return;
      }
      const normalized = normalizeHexColor(trimmed);
      if (normalized && normalized !== hex) onChange(normalized);
    },
    exitEdit
  );

  const draftHex = normalizeHexColor(draft);
  const draftInvalid = draft.trim() !== "" && !draftHex;

  return (
    <Popover
      open={isEditing}
      onClose={() => (draftInvalid ? cancel() : save())}
      content={
        <div
          className={cx(styles.complexEditorPopover, styles.colorEditor)}
          onClick={e => e.stopPropagation()}
          onKeyDown={escapeCancels(cancel)}
        >
          <div className={styles.colorEditorRow}>
            <input
              type="color"
              className={styles.colorNativeInput}
              value={toSixDigitHex(draftHex ?? "#000000")}
              onChange={e => setDraft(e.target.value)}
              aria-label="Pick a color"
            />
            <input
              type="text"
              className={cx(styles.colorHexInput, draftInvalid && styles.editInputInvalid)}
              value={draft}
              placeholder="No color"
              autoFocus
              onChange={e => setDraft(e.target.value)}
              onKeyDown={e => {
                if (e.key === "Enter" && !draftInvalid) {
                  e.preventDefault();
                  save();
                }
              }}
            />
          </div>
          <EditorFooter
            error={draftInvalid ? "Use a hex color such as #6da519" : null}
            hint="Leave empty to remove the color"
            saveDisabled={draftInvalid}
            onSave={save}
            onCancel={cancel}
          />
        </div>
      }
      containerProps={{dimensionX: "fill", dimensionY: "fill", className: styles.cellShellContainer}}
      childrenProps={{dimensionX: "fill", dimensionY: "fill", ...emptyCellLabel(value, propertyKey)}}
    >
      <span
        className={cx(styles.readDisplay, isSelected && styles.cellSelected)}
        title={raw || undefined}
        onClick={e => {
          e.stopPropagation();
          isSelected ? requestEdit() : select();
        }}
        onDoubleClick={e => {
          e.stopPropagation();
          requestEdit();
        }}
      >
        {raw && (
          <>
            <span className={styles.colorSwatch} style={{backgroundColor: hex ?? raw}} aria-hidden="true" />
            <span className={cx(styles.cellText, styles.monoText)}>{hex ?? raw}</span>
          </>
        )}
      </span>
    </Popover>
  );
};
