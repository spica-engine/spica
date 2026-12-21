import React, {useCallback, useEffect, useRef, useState} from "react";
import {useSelector} from "react-redux";
import {Icon} from "@spica/ui-kit";
import type {TypeChangeEvent} from "@spica/ui-kit/dist/custom-hooks/useInputRepresenter";
import StorageFileSelect from "../../organisms/storage-file-select/StorageFileSelect";
import FieldShell from "../field-shell/FieldShell";
import {useUploadFilesMutation, useGetStorageItemQuery} from "../../../store/api/storageApi";
import type {Storage} from "../../../store/api/storageApi";
import {selectToken} from "../../../store/slices/authSlice";
import {formatBytes} from "../../../utils/storage";
import {idOf} from "../../../utils/recordKey";
import styles from "./StorageFieldInput.module.scss";

interface StorageFieldInputProps {
  fieldKey: string;
  title: string;
  description?: string;
  value?: string | null;
  className?: string;
  onChange?: (event: TypeChangeEvent<string | null>) => void;
}

function useAuthorizedPreview(file: Storage | undefined, token: string | null) {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const isImage = Boolean(file?.content?.type?.startsWith("image/"));

  useEffect(() => {
    setPreviewUrl(null);
    if (!isImage || !file?.url || !token) return;
    let objectUrl: string | null = null;
    let cancelled = false;
    fetch(file.url, {headers: {Authorization: `IDENTITY ${token}`}})
      .then(response => (response.ok ? response.blob() : null))
      .then(blob => {
        if (!blob || cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setPreviewUrl(objectUrl);
      })
      .catch(() => setPreviewUrl(null));
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [file?.url, isImage, token]);

  return previewUrl;
}

const StorageFieldInput: React.FC<StorageFieldInputProps> = ({
  fieldKey,
  title,
  description,
  value,
  className,
  onChange
}) => {
  const [isLibraryOpen, setIsLibraryOpen] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploadFiles, {isLoading: isUploading}] = useUploadFilesMutation();
  const token = useSelector(selectToken);

  const storageId = typeof value === "string" && value ? value : null;
  const {data: file, isFetching, isError} = useGetStorageItemQuery(storageId || "", {skip: !storageId});
  const previewUrl = useAuthorizedPreview(storageId ? file : undefined, token);

  const emit = useCallback(
    (next: string | null) => onChange?.({key: fieldKey, value: next}),
    [onChange, fieldKey]
  );

  const handleFileSelect = useCallback(
    (selected: Storage) => {
      emit(idOf(selected) || null);
      setIsLibraryOpen(false);
    },
    [emit]
  );

  const handleUpload = useCallback(
    async (event: React.ChangeEvent<HTMLInputElement>) => {
      const files = event.target.files;
      if (!files?.length) return;
      setUploadError(null);
      try {
        const result = await uploadFiles({files}).unwrap();
        if (result?.length) emit(idOf(result[0]) || null);
      } catch {
        setUploadError("Upload failed. Try again or pick a file from the library.");
      } finally {
        event.target.value = "";
      }
    },
    [uploadFiles, emit]
  );

  const actions = (
    <>
      <button
        type="button"
        className={styles.action}
        onClick={() => fileInputRef.current?.click()}
        disabled={isUploading}
      >
        {isUploading ? "Uploading…" : storageId ? "Upload new" : "Upload"}
      </button>
      <button type="button" className={styles.action} onClick={() => setIsLibraryOpen(true)}>
        {storageId ? "Replace" : "Choose from library"}
      </button>
      {storageId && (
        <button type="button" className={`${styles.action} ${styles.danger}`} onClick={() => emit(null)}>
          Remove
        </button>
      )}
    </>
  );

  return (
    <FieldShell label={title} description={description} className={className}>
      <div className={styles.card}>
        {storageId ? (
          <div className={styles.file}>
            <div className={styles.thumb}>
              {previewUrl ? (
                <img src={previewUrl} alt={file?.name ?? ""} />
              ) : (
                <Icon name="fileDocument" size={20} />
              )}
            </div>
            <div className={styles.meta}>
              <span className={styles.name} title={file?.name ?? storageId}>
                {isFetching ? "Loading…" : isError ? "File not found" : (file?.name ?? storageId)}
              </span>
              <span className={styles.details}>
                {[file?.content?.type, file?.content?.size != null ? formatBytes(file.content.size) : null]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            </div>
          </div>
        ) : (
          <div className={styles.empty}>No file selected</div>
        )}
        <div className={styles.actions}>{actions}</div>
        {uploadError && <div className={styles.error}>{uploadError}</div>}
      </div>
      <input ref={fileInputRef} type="file" hidden onChange={handleUpload} />
      <StorageFileSelect
        isOpen={isLibraryOpen}
        onClose={() => setIsLibraryOpen(false)}
        onFileSelect={handleFileSelect}
      />
    </FieldShell>
  );
};

export default StorageFieldInput;
