import React from "react";
import type { CellRendererProps } from "../types";
import styles from "./Cells.module.scss";
import { Popover } from "@spica/ui-kit";
import type {
  TypeChangeEvent,
  TypeProperties,
} from "@spica/ui-kit/dist/custom-hooks/useInputRepresenter";
import { useCellState } from "../useCellSelection";
import { popoverWidthForSchema } from "./schemaDepth";
import ObjectFieldInput from "../../../atoms/object-field-input/ObjectFieldInput";
import { useDraftEditor } from "./useDraftEditor";
import { CELL_FIELD_OVERRIDES, cellObjectProperties } from "./cellFieldInputs";
import { EditorFooter, escapeCancels } from "./EditorFooter";
import { buildMergePatchValue, prettyJson, sameValue, summarizeObject, emptyCellLabel} from "./cellDisplay";

const cx = (...classes: (string | false | undefined)[]) => classes.filter(Boolean).join(" ");

export const ObjectCell: React.FC<CellRendererProps> = ({
  value,
  onChange,
  property,
  propertyKey,
  rowId,
}) => {
  const { isSelected, isEditing, select, requestEdit, exitEdit } = useCellState(rowId, propertyKey);

  const properties: TypeProperties = React.useMemo(
    () => cellObjectProperties(property),
    [property]
  );

  const preview = summarizeObject(value);

  const popoverWidth = React.useMemo(() => popoverWidthForSchema(property), [property]);

  const { draft, setDraft, save, cancel } = useDraftEditor<any>(
    isEditing,
    () => structuredClone(value ?? {}),
    next => {
      if (!sameValue(next, value ?? {})) onChange(buildMergePatchValue(value, next));
    },
    exitEdit
  );

  const handleObjectChange = React.useCallback(
    (event: TypeChangeEvent<any>) => setDraft(event.value),
    [setDraft]
  );

  return (
    <Popover
      open={isEditing}
      onClose={() => save()}
      content={
        <div
          className={styles.complexEditorPopover}
          style={{ ["--complex-editor-width" as any]: popoverWidth }}
          onClick={e => e.stopPropagation()}
          onKeyDownCapture={e => {
            if (e.key === "Escape") escapeCancels(cancel)(e);
          }}
          onKeyDown={escapeCancels(cancel, save)}
        >
          <ObjectFieldInput
            fieldKey={propertyKey}
            value={draft ?? {}}
            properties={properties}
            onChange={handleObjectChange}
            typeOverrides={CELL_FIELD_OVERRIDES}
            className={styles.objectCell}
          />
          <EditorFooter hint="Esc to cancel" onSave={save} onCancel={cancel} />
        </div>
      }
      containerProps={{ dimensionX: "fill", dimensionY: "fill", className: styles.cellShellContainer }}
      childrenProps={{dimensionX: "fill", dimensionY: "fill", ...emptyCellLabel(value, propertyKey)}}
    >
      <span
        className={cx(styles.readDisplay, isSelected && styles.cellSelected)}
        title={preview ? prettyJson(value) : undefined}
        onClick={e => {
          e.stopPropagation();
          isSelected ? requestEdit() : select();
        }}
        onDoubleClick={e => {
          e.stopPropagation();
          requestEdit();
        }}
      >
        <span className={styles.cellText}>{preview}</span>
      </span>
    </Popover>
  );
};
