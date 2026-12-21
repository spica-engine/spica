import React from "react";
import type { CellRendererProps } from "../types";
import { useCellState } from "../useCellSelection";
import { prettyJson, summarizeJson } from "./cellDisplay";
import styles from "./Cells.module.scss";

const cx = (...classes: (string | false | undefined)[]) => classes.filter(Boolean).join(" ");

export const DefaultCell: React.FC<CellRendererProps> = React.memo(
  ({ value, propertyKey, rowId }) => {
    const { isSelected, select } = useCellState(rowId, propertyKey);

    const text = value !== null && typeof value === "object" ? summarizeJson(value) : value == null ? "" : String(value);
    const title = value !== null && typeof value === "object" ? prettyJson(value) : text;

    return (
      <span
        className={cx(styles.readDisplay, isSelected && styles.cellSelected)}
        title={title || undefined}
        onClick={(e) => {
          e.stopPropagation();
          select();
        }}
      >
        <span className={styles.cellText}>{text}</span>
      </span>
    );
  }
);

DefaultCell.displayName = "DefaultCell";
