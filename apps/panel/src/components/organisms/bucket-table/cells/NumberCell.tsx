import React, { useEffect, useRef, useState } from "react";
import type { CellRendererProps } from "../types";
import { useCellState } from "../useCellSelection";
import { formatNumber, parseNumberInput } from "../../../../utils/numberInput";
import styles from "./Cells.module.scss";

const cx = (...classes: (string | false | undefined)[]) => classes.filter(Boolean).join(" ");

const toBuffer = (value: any) => (value != null ? String(value) : "");

export const NumberCell: React.FC<CellRendererProps> = React.memo(
  ({ value, onChange, property, propertyKey, rowId }) => {
    const { isSelected, isEditing, editSeed, select, requestEdit, exitEdit, moveSelection } =
      useCellState(rowId, propertyKey);

    const integer = property?.type === "integer";
    const [editValue, setEditValue] = useState<string>(toBuffer(value));
    const [error, setError] = useState<string | null>(null);
    const cancelledRef = useRef(false);
    const prevEditingRef = useRef(isEditing);

    useEffect(() => {
      if (!isEditing) setEditValue(toBuffer(value));
    }, [value, isEditing]);

    useEffect(() => {
      if (isEditing) {
        setEditValue(editSeed != null ? editSeed : toBuffer(value));
        setError(null);
      }
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isEditing]);

    useEffect(() => {
      const was = prevEditingRef.current;
      prevEditingRef.current = isEditing;
      if (was && !isEditing) {
        if (!cancelledRef.current) {
          const parsed = parseNumberInput(editValue, { integer });
          if (parsed.ok && parsed.value !== (value ?? null)) onChange(parsed.value);
        }
        cancelledRef.current = false;
        setError(null);
      }
    }, [isEditing, editValue, value, onChange, integer]);

    const tryCommit = (): boolean => {
      const parsed = parseNumberInput(editValue, { integer });
      if (!parsed.ok) {
        setError(parsed.error);
        return false;
      }
      exitEdit();
      return true;
    };

    if (!isEditing) {
      const hasValue = typeof value === "number" || (typeof value === "string" && value !== "");
      const display = typeof value === "number" ? formatNumber(value) : hasValue ? String(value) : "";
      return (
        <span
          className={cx(styles.readDisplay, styles.numberDisplay, isSelected && styles.cellSelected)}
          title={hasValue ? String(value) : undefined}
          onClick={(e) => {
            e.stopPropagation();
            isSelected ? requestEdit() : select();
          }}
          onDoubleClick={(e) => {
            e.stopPropagation();
            requestEdit();
          }}
        >
          <span className={styles.cellText}>{display}</span>
        </span>
      );
    }

    return (
      <input
        type="text"
        inputMode="decimal"
        className={cx(styles.editInput, !!error && styles.editInputInvalid)}
        value={editValue}
        title={error ?? "Enter to save · Esc to cancel"}
        aria-invalid={!!error}
        autoFocus
        onFocus={(e) => {
          const input = e.currentTarget;
          if (editSeed != null) {
            const len = input.value.length;
            input.setSelectionRange(len, len);
          } else {
            input.select();
          }
        }}
        onChange={(e) => {
          setEditValue(e.target.value);
          if (error) setError(null);
        }}
        onBlur={() => {
          if (!parseNumberInput(editValue, { integer }).ok) cancelledRef.current = true;
          exitEdit();
        }}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            e.stopPropagation();
            tryCommit();
          } else if (e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            cancelledRef.current = true;
            setEditValue(toBuffer(value));
            exitEdit();
          } else if (e.key === "Tab") {
            e.preventDefault();
            e.stopPropagation();
            if (tryCommit()) moveSelection(e.shiftKey ? "left" : "right");
          }
        }}
      />
    );
  }
);

NumberCell.displayName = "NumberCell";
