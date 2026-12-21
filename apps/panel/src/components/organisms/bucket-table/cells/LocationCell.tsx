import React from "react";
import type {CellRendererProps} from "../types";
import {LocationInput, Popover} from "@spica/ui-kit";
import {useCellState} from "../useCellSelection";
import {useDraftEditor} from "./useDraftEditor";
import {EditorFooter, escapeCancels} from "./EditorFooter";
import {formatLatLng, toGeoPoint, toLatLng, type LatLng, emptyCellLabel} from "./cellDisplay";
import styles from "./Cells.module.scss";

const cx = (...classes: (string | false | undefined)[]) => classes.filter(Boolean).join(" ");

const sameLatLng = (a: LatLng | null, b: LatLng | null) =>
  a === b || (!!a && !!b && a.lat === b.lat && a.lng === b.lng);

export const LocationCell: React.FC<CellRendererProps> = ({
  value,
  onChange,
  property,
  propertyKey,
  rowId,
}) => {
  const {isSelected, isEditing, select, requestEdit, exitEdit} = useCellState(rowId, propertyKey);

  const stored = toLatLng(value);
  const label = formatLatLng(stored);

  const {draft, setDraft, save, cancel} = useDraftEditor<LatLng | null>(
    isEditing,
    () => stored,
    next => {
      if (next && !sameLatLng(next, stored)) onChange(toGeoPoint(next));
    },
    exitEdit
  );

  return (
    <Popover
      open={isEditing}
      onClose={() => save()}
      content={
        <div
          className={cx(styles.complexEditorPopover, styles.locationEditor)}
          onClick={e => e.stopPropagation()}
          onKeyDownCapture={e => {
            if (e.key === "Escape") escapeCancels(cancel)(e);
          }}
        >
          <LocationInput
            title={property?.title || propertyKey}
            coordinates={draft ?? undefined}
            onChange={coordinates => setDraft({lat: Number(coordinates.lat), lng: Number(coordinates.lng)})}
          />
          <EditorFooter hint={draft ? formatLatLng(draft) : "Click the map to set a point"} onSave={save} onCancel={cancel} />
        </div>
      }
      containerProps={{ dimensionX: "fill", dimensionY: "fill", className: styles.cellShellContainer }}
      childrenProps={{dimensionX: "fill", dimensionY: "fill", ...emptyCellLabel(value, propertyKey)}}
    >
      <span
        className={cx(styles.readDisplay, isSelected && styles.cellSelected)}
        title={label || undefined}
        onClick={e => {
          e.stopPropagation();
          isSelected ? requestEdit() : select();
        }}
        onDoubleClick={e => {
          e.stopPropagation();
          requestEdit();
        }}
      >
        <span className={cx(styles.cellText, styles.monoText)}>{label}</span>
      </span>
    </Popover>
  );
};
