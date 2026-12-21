import React, {useCallback, useMemo, useState} from "react";
import {Icon, useInputRepresenter} from "@spica/ui-kit";
import type {
  TypeChangeEvent,
  TypeInputTypeMap,
  TypeProperties
} from "@spica/ui-kit/dist/custom-hooks/useInputRepresenter";
import JsonFieldInput from "../../molecules/json-field-input/JsonFieldInput";
import FieldShell from "../field-shell/FieldShell";
import {FIELD_REGISTRY} from "../../../domain/fields/registry";
import type {FieldKind} from "../../../domain/fields/types";
import {summarizeArrayItem} from "./arrayItemSummary";
import styles from "./ArrayFieldInput.module.scss";

interface ArrayFieldInputProps {
  fieldKey: string;
  title: string;
  description?: string;
  className?: string;
  value?: unknown;
  items?: any;
  minItems?: number;
  maxItems?: number;
  errors?: any;
  onChange?: (event: TypeChangeEvent<any>) => void;
  typeOverrides?: Partial<TypeInputTypeMap>;
}

const ITEM_KEY = "item";

type ItemEditorProps = {
  itemProperty: any;
  value: unknown;
  onChange: (next: unknown) => void;
  typeOverrides?: Partial<TypeInputTypeMap>;
};

const ArrayItemEditor = ({itemProperty, value, onChange, typeOverrides}: ItemEditorProps) => {
  const properties = useMemo(
    () => ({[ITEM_KEY]: {...itemProperty, title: ""}}) as TypeProperties,
    [itemProperty]
  );
  const inputs = useInputRepresenter({
    properties,
    value: {[ITEM_KEY]: value} as any,
    onChange: next => onChange(next?.[ITEM_KEY]),
    typeOverrides
  });
  return <>{inputs}</>;
};

const defaultItemValue = (items: any) => {
  if (items?.type === "object") return {};
  const field = FIELD_REGISTRY[items?.type as FieldKind];
  const value = field?.getDefaultValue({...items, default: undefined});
  return value === undefined ? null : value;
};

const ArrayFieldInput: React.FC<ArrayFieldInputProps> = ({
  fieldKey,
  title,
  description,
  className,
  value,
  items,
  minItems,
  maxItems,
  onChange,
  typeOverrides
}) => {
  const itemType: string | undefined = items?.type;
  const hasItemProperties = !!items?.properties && Object.keys(items.properties).length > 0;
  const useFreeFormJson =
    !items || (itemType === "object" && !hasItemProperties) || itemType === "array";

  const currentItems: any[] = useMemo(() => (Array.isArray(value) ? value : []), [value]);
  const [expanded, setExpanded] = useState<Record<number, boolean>>({});
  const [removed, setRemoved] = useState<{index: number; item: unknown} | null>(null);

  const emitArray = useCallback(
    (next: any[]) => onChange?.({key: fieldKey, value: next}),
    [onChange, fieldKey]
  );

  if (useFreeFormJson) {
    return (
      <JsonFieldInput
        fieldKey={fieldKey}
        title={title}
        description={description}
        value={value}
        className={className}
        onChange={onChange}
      />
    );
  }

  const canRemove = minItems == null || currentItems.length > minItems;
  const canAdd = maxItems == null || currentItems.length < maxItems;
  const collapsible = itemType === "object";

  const handleAdd = () => {
    if (!canAdd) return;
    setExpanded(prev => ({...prev, [currentItems.length]: true}));
    setRemoved(null);
    emitArray([...currentItems, defaultItemValue(items)]);
  };

  const handleRemove = (index: number) => {
    setRemoved({index, item: currentItems[index]});
    setExpanded({});
    emitArray(currentItems.filter((_, i) => i !== index));
  };

  const handleUndo = () => {
    if (!removed) return;
    const next = currentItems.slice();
    next.splice(Math.min(removed.index, next.length), 0, removed.item);
    setRemoved(null);
    emitArray(next);
  };

  const handleMove = (index: number, offset: number) => {
    const target = index + offset;
    if (target < 0 || target >= currentItems.length) return;
    const next = currentItems.slice();
    [next[index], next[target]] = [next[target], next[index]];
    setExpanded(prev => ({...prev, [index]: prev[target], [target]: prev[index]}));
    emitArray(next);
  };

  const countLabel = `${currentItems.length} item${currentItems.length === 1 ? "" : "s"}`;

  return (
    <FieldShell
      label={title}
      description={description}
      className={className}
      actions={<span className={styles.count}>{countLabel}</span>}
    >
      <div className={styles.arrayFieldInput}>
        {currentItems.length === 0 && <div className={styles.empty}>No items yet.</div>}
        {currentItems.map((item, index) => {
          const isOpen = !collapsible || expanded[index] === true;
          const summary = collapsible ? summarizeArrayItem(item, items?.properties) : "";
          return (
            <div className={styles.item} key={index}>
              <div className={styles.itemHeader}>
                {collapsible ? (
                  <button
                    type="button"
                    className={styles.itemToggle}
                    onClick={() => setExpanded(prev => ({...prev, [index]: !isOpen}))}
                    aria-expanded={isOpen}
                  >
                    <span className={`${styles.chevron} ${isOpen ? styles.chevronOpen : ""}`}>
                      <Icon name="chevronDown" size={12} />
                    </span>
                    <span className={styles.itemIndex}>Item {index + 1}</span>
                    {!isOpen && summary && <span className={styles.summary}>{summary}</span>}
                  </button>
                ) : (
                  <span className={styles.itemIndex}>Item {index + 1}</span>
                )}
                <div className={styles.itemActions}>
                  <button
                    type="button"
                    className={styles.iconButton}
                    onClick={() => handleMove(index, -1)}
                    disabled={index === 0}
                    aria-label={`Move item ${index + 1} up`}
                  >
                    <Icon name="arrowUp" size={12} />
                  </button>
                  <button
                    type="button"
                    className={styles.iconButton}
                    onClick={() => handleMove(index, 1)}
                    disabled={index === currentItems.length - 1}
                    aria-label={`Move item ${index + 1} down`}
                  >
                    <Icon name="arrowDown" size={12} />
                  </button>
                  <button
                    type="button"
                    className={`${styles.iconButton} ${styles.remove}`}
                    onClick={() => handleRemove(index)}
                    disabled={!canRemove}
                    aria-label={`Remove item ${index + 1}`}
                  >
                    <Icon name="delete" size={12} />
                  </button>
                </div>
              </div>
              {isOpen && (
                <div className={styles.itemBody}>
                  <ArrayItemEditor
                    itemProperty={items}
                    value={item}
                    typeOverrides={typeOverrides}
                    onChange={next => {
                      const nextItems = currentItems.slice();
                      nextItems[index] = next;
                      emitArray(nextItems);
                    }}
                  />
                </div>
              )}
            </div>
          );
        })}
        {removed && (
          <div className={styles.undo}>
            Item {removed.index + 1} removed.
            <button type="button" className={styles.linkButton} onClick={handleUndo}>
              Undo
            </button>
          </div>
        )}
        <button type="button" className={styles.addButton} onClick={handleAdd} disabled={!canAdd}>
          <Icon name="plus" size={12} />
          Add item
        </button>
      </div>
    </FieldShell>
  );
};

export default React.memo(ArrayFieldInput);
