import React, { useState, useCallback, useMemo } from "react";
import { Popover, Icon } from "@spica/ui-kit";
import type { CellRendererProps } from "../types";
import StorageFileSelect from "../../storage-file-select/StorageFileSelect";
import { useGetStorageItemQuery } from "../../../../store/api/storageApi";
import type { Storage } from "../../../../store/api/storageApi";
import { useCellState } from "../useCellSelection";
import { escapeCancels } from "./EditorFooter";
import {emptyCellLabel} from "./cellDisplay";
import styles from "./Cells.module.scss";
import { idOf } from "../../../../utils/recordKey";

const cx = (...classes: (string | false | undefined)[]) => classes.filter(Boolean).join(" ");

const isUrl = (value: string) => /^(https?:)?\/\//i.test(value) || value.startsWith("data:");

const nameFromUrl = (url: string) => {
  try {
    const path = new URL(url, "http://local").pathname;
    return decodeURIComponent(path.split("/").filter(Boolean).pop() ?? url);
  } catch {
    return url;
  }
};

export const StorageCell: React.FC<CellRendererProps> = ({ value, onChange, propertyKey, rowId }) => {
  const { isSelected, isEditing, select, requestEdit, exitEdit } = useCellState(rowId, propertyKey);
  const [isPickerOpen, setIsPickerOpen] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);

  const storageId = useMemo(() => {
    if (!value) return null;
    if (typeof value === "string") return isUrl(value) ? null : value;
    if (typeof value === "object" && idOf(value)) return idOf(value)!;
    return null;
  }, [value]);

  const { data: fetchedStorage, isError, isFetching } = useGetStorageItemQuery(storageId || "", {
    skip: !storageId || typeof value === "object",
  });

  const storage: Storage | null = useMemo(() => {
    if (!value) return null;
    if (typeof value === "object" && idOf(value)) return value as Storage;
    if (typeof value === "string" && fetchedStorage) return fetchedStorage;
    return null;
  }, [value, fetchedStorage]);

  const hasValue = !!value;
  const missing = hasValue && !storage && isError;
  const fileName = storage?.name ?? (typeof value === "string" && isUrl(value) ? nameFromUrl(value) : null);
  const isImage = !!storage?.content?.type?.startsWith("image/") && !!storage?.url;

  const closeEditor = useCallback(() => {
    setConfirmRemove(false);
    exitEdit();
  }, [exitEdit]);

  const handleFileSelect = useCallback(
    (file: Storage) => {
      const id = idOf(file);
      if (id) onChange(id);
      setIsPickerOpen(false);
      closeEditor();
    },
    [onChange, closeEditor]
  );

  const handleRemove = useCallback(() => {
    if (!confirmRemove) {
      setConfirmRemove(true);
      return;
    }
    onChange(null);
    closeEditor();
  }, [confirmRemove, onChange, closeEditor]);

  let display: React.ReactNode = null;
  if (missing) {
    display = (
      <span className={styles.storageMissing}>
        <Icon name="close" size={12} />
        File not found
      </span>
    );
  } else if (fileName) {
    display = (
      <>
        {isImage ? (
          <img className={styles.storageThumb} src={storage!.url} alt="" loading="lazy" />
        ) : (
          <Icon name="fileDocument" size={14} />
        )}
        <span className={styles.cellText}>{fileName}</span>
      </>
    );
  } else if (hasValue && isFetching) {
    display = <span className={styles.editorHint}>Loading…</span>;
  }

  return (
    <>
      <Popover
        open={isEditing && !isPickerOpen}
        onClose={closeEditor}
        content={
          <div
            className={cx(styles.complexEditorPopover, styles.storageEditor)}
            onClick={e => e.stopPropagation()}
            onKeyDown={escapeCancels(closeEditor)}
          >
            <span className={styles.storageEditorName} title={fileName ?? undefined}>
              {missing ? "The linked file no longer exists" : fileName ?? "No file"}
            </span>
            <div className={styles.editorActions}>
              <button type="button" className={styles.textButton} autoFocus onClick={() => setIsPickerOpen(true)}>
                {hasValue ? "Choose another file…" : "Choose a file…"}
              </button>
              {hasValue && (
                <button
                  type="button"
                  className={cx(styles.textButton, styles.textButtonDanger)}
                  onClick={handleRemove}
                >
                  {confirmRemove ? "Click again to remove" : "Remove"}
                </button>
              )}
            </div>
          </div>
        }
        containerProps={{ dimensionX: "fill", dimensionY: "fill", className: styles.cellShellContainer }}
        childrenProps={{dimensionX: "fill", dimensionY: "fill", ...emptyCellLabel(value, propertyKey)}}
      >
        <span
          className={cx(styles.readDisplay, isSelected && styles.cellSelected)}
          title={fileName ?? (missing ? "File not found" : undefined)}
          onClick={e => {
            e.stopPropagation();
            isSelected ? requestEdit() : select();
          }}
          onDoubleClick={e => {
            e.stopPropagation();
            requestEdit();
          }}
        >
          {display}
        </span>
      </Popover>
      <StorageFileSelect
        isOpen={isPickerOpen}
        onClose={() => {
          setIsPickerOpen(false);
          closeEditor();
        }}
        onFileSelect={handleFileSelect}
      />
    </>
  );
};
