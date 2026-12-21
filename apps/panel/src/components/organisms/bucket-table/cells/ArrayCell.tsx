import {Popover} from "@spica/ui-kit";
import type {TypeChangeEvent} from "@spica/ui-kit/dist/custom-hooks/useInputRepresenter";
import React from "react";
import type {CellRendererProps} from "../types";
import {useCellState} from "../useCellSelection";
import {popoverWidthForSchema} from "./schemaDepth";
import ArrayFieldInput from "../../../atoms/array-field-input/ArrayFieldInput";
import {useDraftEditor} from "./useDraftEditor";
import {CELL_FIELD_OVERRIDES, cellArrayItems} from "./cellFieldInputs";
import {EditorFooter, escapeCancels} from "./EditorFooter";
import {arrayItemLabel, normalizeHexColor, sameValue, emptyCellLabel} from "./cellDisplay";
import {useGetStorageItemQuery} from "../../../../store/api/storageApi";
import styles from "./Cells.module.scss";

const cx = (...classes: (string | false | undefined)[]) => classes.filter(Boolean).join(" ");

const MAX_BADGES = 2;

const StorageItemName: React.FC<{id: unknown}> = ({id}) => {
  const storageId = typeof id === "string" ? id : "";
  const {data, isError} = useGetStorageItemQuery(storageId, {skip: !storageId});
  if (data?.name) return <>{data.name}</>;
  return <>{isError ? "Missing file" : "File"}</>;
};

const ArrayBadgeContent: React.FC<{itemType?: string; item: unknown; label: string}> = ({
  itemType,
  item,
  label
}) => {
  if (itemType === "storage") return <StorageItemName id={item} />;
  if (itemType === "color") {
    const hex = normalizeHexColor(item);
    return (
      <>
        {hex && <span className={styles.badgeSwatch} style={{background: hex}} aria-hidden="true" />}
        {label}
      </>
    );
  }
  return <>{label}</>;
};

export const ArrayCell: React.FC<CellRendererProps> = ({
  value,
  onChange,
  property,
  propertyKey,
  rowId,
}) => {
  const {isSelected, isEditing, select, requestEdit, exitEdit} = useCellState(rowId, propertyKey);

  const normalizedItems = React.useMemo(() => cellArrayItems(property), [property]);

  const items: any[] = Array.isArray(value) ? value : [];
  const isObjectArray = property.items?.type === "object" || items.some(item => item && typeof item === "object");
  const labels = items.map(arrayItemLabel);

  const popoverWidth = React.useMemo(() => popoverWidthForSchema(property), [property]);

  const {draft, setDraft, save, cancel} = useDraftEditor<any[]>(
    isEditing,
    () => structuredClone(items),
    next => {
      if (!sameValue(next, items)) onChange(next);
    },
    exitEdit
  );

  const handleArrayChange = React.useCallback(
    (event: TypeChangeEvent<any>) => setDraft(Array.isArray(event.value) ? event.value : []),
    [setDraft]
  );

  const countLabel = `${items.length} ${items.length === 1 ? "item" : "items"}`;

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
          <ArrayFieldInput
            fieldKey={propertyKey}
            title=""
            value={draft}
            items={normalizedItems}
            onChange={handleArrayChange}
            typeOverrides={CELL_FIELD_OVERRIDES}
          />
          <EditorFooter hint="Esc to cancel" onSave={save} onCancel={cancel} />
        </div>
      }
      containerProps={{ dimensionX: "fill", dimensionY: "fill", className: styles.cellShellContainer }}
      childrenProps={{dimensionX: "fill", dimensionY: "fill", ...emptyCellLabel(value, propertyKey)}}
    >
      <span
        className={cx(
          styles.readDisplay,
          styles.arrayReadDisplay,
          isSelected && styles.cellSelected
        )}
        title={labels.length ? labels.join("\n") : undefined}
        onClick={e => {
          e.stopPropagation();
          isSelected ? requestEdit() : select();
        }}
        onDoubleClick={e => {
          e.stopPropagation();
          requestEdit();
        }}
      >
        {isObjectArray && items.length > 0 && (
          <span className={styles.arrayCount}>{countLabel}</span>
        )}
        {labels.slice(0, MAX_BADGES).map((label, index) => (
          <span key={index} className={styles.arrayBadge}>
            <ArrayBadgeContent itemType={property.items?.type} item={items[index]} label={label} />
          </span>
        ))}
        {items.length > MAX_BADGES && (
          <span className={styles.arrayBadgeMore}>+{items.length - MAX_BADGES}</span>
        )}
      </span>
    </Popover>
  );
};
