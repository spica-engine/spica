import React, {useCallback, useMemo} from "react";
import {Icon} from "@spica/ui-kit";
import RelationInput from "../relation-input/RelationInput";
import type {TypeChangeEvent} from "@spica/ui-kit/dist/custom-hooks/useInputRepresenter";
import FieldShell from "../field-shell/FieldShell";
import styles from "./RelationFieldInput.module.scss";
import {idOf} from "../../../utils/recordKey";

type RelationValue = {value: string; label?: string};

interface RelationFieldInputProps {
  fieldKey: string;
  title: string;
  description?: string;
  className?: string;
  popupClassName?: string;
  relationType?: "onetoone" | "onetomany" | string;
  value?: RelationValue | RelationValue[] | string | null;
  getOptions: () => Promise<any[]>;
  loadMoreOptions: () => Promise<any[]>;
  searchOptions: (search: string) => Promise<any[]>;
  totalOptionsLength: number;
  onChange?: (event: TypeChangeEvent<any>) => void;
  /**
   * Navigate to a selected related document. Routing is the caller's concern —
   * this atom stays router-free (see .claude/instructions/atomic-design.md); when
   * omitted, the "open" chips are not rendered.
   */
  onNavigate?: (documentId: string) => void;
}

/**
 * ui-kit's RelationInput calls `.map` on the value it receives. Before the async
 * relation labels resolve (the first drawer open, and again during the outside-click
 * close transition) that value is still a non-array — a single related document for
 * onetoone, or a bare id/undefined — which throws "map is not a function" deep inside
 * ui-kit. Coercing it to an array here, at the exact point ui-kit consumes it,
 * guarantees the crash can never happen regardless of open/close timing.
 */
/**
 * Until the drawer swaps in resolved labels, a relation value can be a bare id or
 * the full related document (rows fetched with relation=true). The chips render
 * `label`, so normalise every shape to {value, label} — never an empty chip.
 */
const toLabeledValue = (item: unknown): RelationValue | null => {
  if (typeof item === "string") return item ? {value: item, label: item} : null;
  if (!item || typeof item !== "object") return null;
  const record = item as Record<string, unknown>;
  const id = record.value ?? idOf(record);
  if (typeof id !== "string" || !id) return null;
  const label = [record.label, record.title, record.name].find(
    (candidate): candidate is string => typeof candidate === "string" && candidate.trim() !== ""
  );
  return {value: id, label: label ?? id};
};

const RelationFieldInput: React.FC<RelationFieldInputProps> = ({
  fieldKey,
  title,
  description,
  className,
  popupClassName,
  relationType,
  value,
  getOptions,
  loadMoreOptions,
  searchOptions,
  totalOptionsLength,
  onChange,
  onNavigate
}) => {
  const safeValue = useMemo(() => {
    const list = Array.isArray(value) ? value : value == null || value === "" ? [] : [value];
    return list.map(toLabeledValue).filter((item): item is RelationValue => item !== null);
  }, [value]);

  // The selected related documents, normalized to { id, label } so each can be
  // rendered as a link into the target bucket's detail view.
  const linkedDocuments = useMemo(
    () => safeValue.map(item => ({id: item.value, label: item.label || item.value})),
    [safeValue]
  );

  const handleChange = useCallback(
    (next: any) => {
      onChange?.({key: fieldKey, value: next});
    },
    [onChange, fieldKey]
  );

  const isMany = relationType === "onetomany";

  return (
    <FieldShell
      label={title}
      description={description}
      actions={
        <span className={styles.cardinality}>
          {isMany ? "Many related entries" : "One related entry"}
        </span>
      }
    >
      <div className={styles.wrapper}>
        <RelationInput
          value={safeValue as any}
          onChange={handleChange}
          label=""
          getOptions={getOptions}
          loadMoreOptions={loadMoreOptions}
          searchOptions={searchOptions}
          totalOptionsLength={totalOptionsLength}
          multiple={isMany}
          showModeDisplay={false}
          selectProps={{popupClassName: popupClassName || ""} as any}
          className={className}
        />
        {onNavigate && linkedDocuments.length > 0 && (
          <div className={styles.links}>
            <span className={styles.linksLabel}>Open:</span>
            {linkedDocuments.map(doc => (
              <button
                key={doc.id}
                type="button"
                className={styles.openLink}
                title={`Open ${doc.label}`}
                aria-label={`Open ${doc.label}`}
                onClick={() => onNavigate(doc.id)}
              >
                <Icon name="external" size={12} />
                {!isMany && <span className={styles.linkLabel}>{doc.label}</span>}
                {isMany && <span className={styles.linkIndex}>{linkedDocuments.indexOf(doc) + 1}</span>}
              </button>
            ))}
          </div>
        )}
      </div>
    </FieldShell>
  );
};

export default RelationFieldInput;
