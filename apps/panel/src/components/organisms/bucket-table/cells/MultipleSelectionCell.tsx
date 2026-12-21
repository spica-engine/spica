import React from "react";
import { Popover } from "@spica/ui-kit";
import type { CellRendererProps } from "../types";
import { useCellState } from "../useCellSelection";
import { useDraftEditor } from "./useDraftEditor";
import { EditorFooter, escapeCancels } from "./EditorFooter";
import { sameValue, emptyCellLabel} from "./cellDisplay";
import styles from "./Cells.module.scss";

const cx = (...classes: (string | false | undefined)[]) => classes.filter(Boolean).join(" ");

const MAX_CHIPS = 2;

export const MultipleSelectionCell: React.FC<CellRendererProps> = ({
  value,
  onChange,
  property,
  propertyKey,
  rowId,
}) => {
  const { isSelected, isEditing, select, requestEdit, exitEdit } = useCellState(rowId, propertyKey);
  const options: (string | number)[] = property.items?.enum || property.enum || [];
  const selected: (string | number)[] = Array.isArray(value) ? value : [];

  const { draft, setDraft, save, cancel } = useDraftEditor<(string | number)[]>(
    isEditing,
    () => [...selected],
    next => {
      const ordered = options.filter(option => next.includes(option));
      if (!sameValue(ordered, selected)) onChange(ordered);
    },
    exitEdit
  );

  const toggle = (option: string | number) => {
    setDraft(draft.includes(option) ? draft.filter(item => item !== option) : [...draft, option]);
  };

  return (
    <Popover
      open={isEditing}
      onClose={() => save()}
      content={
        <div
          className={cx(styles.complexEditorPopover, styles.multiSelectEditor)}
          onClick={e => e.stopPropagation()}
          onKeyDown={escapeCancels(cancel, save)}
        >
          <div className={styles.multiSelectOptions} role="listbox" aria-multiselectable="true">
            {options.length === 0 && <span className={styles.editorHint}>No options defined for this field</span>}
            {options.map((option, index) => (
              <label key={String(option)} className={styles.multiSelectOption}>
                <input
                  type="checkbox"
                  checked={draft.includes(option)}
                  autoFocus={index === 0}
                  onChange={() => toggle(option)}
                />
                <span>{String(option)}</span>
              </label>
            ))}
          </div>
          <EditorFooter hint="Esc to cancel" onSave={save} onCancel={cancel} />
        </div>
      }
      containerProps={{ dimensionX: "fill", dimensionY: "fill", className: styles.cellShellContainer }}
      childrenProps={{dimensionX: "fill", dimensionY: "fill", ...emptyCellLabel(value, propertyKey)}}
    >
      <span
        className={cx(styles.readDisplay, styles.arrayReadDisplay, isSelected && styles.cellSelected)}
        title={selected.length ? selected.join(", ") : undefined}
        onClick={e => {
          e.stopPropagation();
          isSelected ? requestEdit() : select();
        }}
        onDoubleClick={e => {
          e.stopPropagation();
          requestEdit();
        }}
      >
        {selected.slice(0, MAX_CHIPS).map(item => (
          <span key={String(item)} className={styles.arrayBadge}>
            {String(item)}
          </span>
        ))}
        {selected.length > MAX_CHIPS && (
          <span className={styles.arrayBadgeMore}>+{selected.length - MAX_CHIPS}</span>
        )}
      </span>
    </Popover>
  );
};
