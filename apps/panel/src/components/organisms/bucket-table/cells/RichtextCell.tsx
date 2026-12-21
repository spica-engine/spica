import React from "react";
import type { CellRendererProps } from "../types";
import { useCellState } from "../useCellSelection";
import { richTextToPlain } from "./cellDisplay";
import styles from "./Cells.module.scss";

const cx = (...classes: (string | false | undefined)[]) => classes.filter(Boolean).join(" ");

export const RichtextCell: React.FC<CellRendererProps> = React.memo(({ value, propertyKey, rowId }) => {
  const { isSelected, select } = useCellState(rowId, propertyKey);
  const text = richTextToPlain(value);

  return (
    <span
      className={cx(styles.readDisplay, isSelected && styles.cellSelected)}
      title={text ? `${text.length > 500 ? `${text.slice(0, 500)}…` : text}\n\nOpen the entry to edit rich text` : undefined}
      onClick={(e) => {
        e.stopPropagation();
        select();
      }}
    >
      <span className={styles.cellText}>{text}</span>
    </span>
  );
});

RichtextCell.displayName = "RichtextCell";
