
import {useRef, useEffect, useMemo, useState} from "react";
import {FlexElement, Spinner} from "@spica/ui-kit";
import {useAppSelector, useAppDispatch} from "../../../../store/hook";
import {
  selectDirectory,
  setDirectory,
  handleFolderClick as handleFolderClickAction,
  selectSearchQuery,
  selectSearchResults,
  selectStorageFilterQuery
} from "../../../../store";
import {useDragAndDrop} from "../../hooks/useDragAndDrop";
import {useStorageDataSync} from "../../hooks/useStorageDataSync";
import {useFileOperations} from "../../hooks/useFileOperations";
import {ROOT_PATH} from "../../constants";
import type {
  DirectoryItem,
  TypeDirectories,
} from "../../../../types/storage";
import styles from "./StorageColumns.module.scss";
import { DroppableColumn } from "../droppable-column/DroppableColumn";
import { StorageItem } from "../storage-item/StorageItem";
import { StorageItemColumn } from "../storage-column/StorageColumn";
import { idOf } from "../../../../utils/recordKey";
import { naturalCompare } from "../../../../utils/naturalCompare";

interface StorageColumnsProps {
  readonly setPreviewFile: (file?: DirectoryItem) => void;
  readonly handleClosePreview: () => void;
  readonly previewFile?: DirectoryItem;
}


export function StorageItemColumns({
  setPreviewFile,
  handleClosePreview,
  previewFile
}: StorageColumnsProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const dispatch = useAppDispatch();
  const directory = useAppSelector(selectDirectory);
  const searchQuery = useAppSelector(selectSearchQuery);
  const searchResults = useAppSelector(selectSearchResults);
  const activeFilterQuery = useAppSelector(selectStorageFilterQuery);
  const [isSearchViewActive, setIsSearchViewActive] = useState(false);
  const lastActivatedQueryRef = useRef("");

  const handleSetDirectory = (dirs: TypeDirectories) => {
    dispatch(setDirectory(dirs));
  };

  useStorageDataSync(directory, handleSetDirectory, activeFilterQuery);
  const {onUploadComplete} = useFileOperations(directory, handleSetDirectory, setPreviewFile);
  const {handleDrop} = useDragAndDrop(directory, handleSetDirectory);

  const handleFolderClick = (
    folderName: string,
    fullPath: string,
    directoryDepth: number,
    wasActive: boolean
  ) => {
    handleClosePreview();
    dispatch(
      handleFolderClickAction({
        folderName,
        fullPath,
        directoryDepth,
        wasActive,
        isFilteringOrSearching: false
      })
    );
  };

  const isSearching = isSearchViewActive;

  useEffect(() => {
    const trimmedQuery = searchQuery.trim();
    const hasSearchQuery = trimmedQuery.length > 0;

    if (!hasSearchQuery) {
      setIsSearchViewActive(false);
      lastActivatedQueryRef.current = "";
      return;
    }

    if (searchResults.length > 0 && searchQuery !== lastActivatedQueryRef.current) {
      setIsSearchViewActive(true);
      lastActivatedQueryRef.current = searchQuery;
    }
  }, [searchQuery, searchResults]);

  const visibleDirectories = useMemo(
    () =>
      directory
        .filter(dir => dir.currentDepth)
        .sort((a, b) => (a.currentDepth || 0) - (b.currentDepth || 0)),
    [directory]
  );

  const maxDepth = useMemo(
    () => Math.max(...visibleDirectories.map(dir => dir.currentDepth || 0), 0),
    [visibleDirectories]
  );

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const checkScrollable = () => {
      if (container.scrollWidth > container.clientWidth) {
        container.scrollTo({left: container.scrollWidth, behavior: "smooth"});
      }
    };

    checkScrollable();

    const resizeObserver = new ResizeObserver(checkScrollable);
    resizeObserver.observe(container);

    return () => resizeObserver.disconnect();
  }, [visibleDirectories]);

  return (
    <div ref={containerRef} className={styles.container}>
      <FlexElement className={styles.columns} gap={0}>
        {visibleDirectories.map(dir => {
          const orderedItems = [...(dir.items || [])].sort((a, b) => {
            const aIsDir = a.content?.type === "inode/directory";
            const bIsDir = b.content?.type === "inode/directory";
            if (aIsDir !== bIsDir) return aIsDir ? -1 : 1;
            const firstName = a.label || a.name;
            const secondName = b.label || b.name;
            return naturalCompare(firstName, secondName);
          });

          const isSearchColumn = isSearching && (dir.currentDepth || 0) === 1;
          const itemsToRender = isSearchColumn ? searchResults : orderedItems;

          const folderPath =
            dir.fullPath === ROOT_PATH
              ? ""
              : dir.fullPath.split("/").filter(Boolean).join("/") + "/";

          const isLastColumn = isSearchColumn
            ? visibleDirectories.length === 1
            : maxDepth === dir.currentDepth;

          const columnClassName = `${styles.storageItemColumnContainer} ${
            isLastColumn ? styles.lastColumn : ""
          }`;

          if (isSearchColumn) {
            return (
              <div className={columnClassName} key={`${dir.fullPath}-search`}>
                <StorageItemColumn
                  items={itemsToRender}
                  handleFolderClick={handleFolderClick}
                  setPreviewFile={setPreviewFile}
                  depth={dir.currentDepth || 0}
                  directory={directory}
                  previewFileId={idOf(previewFile)}
                  prefix=""
                  onUploadComplete={onUploadComplete}
                  isDraggingDisabled
                  StorageItem={StorageItem}
                />
              </div>
            );
          }

          return dir.items ? (
            <DroppableColumn
              key={dir.fullPath}
              folderPath={folderPath}
              items={orderedItems}
              onDrop={handleDrop}
              className={columnClassName}
            >
              <StorageItemColumn
                items={itemsToRender}
                handleFolderClick={handleFolderClick}
                setPreviewFile={setPreviewFile}
                depth={dir.currentDepth || 0}
                directory={directory}
                previewFileId={idOf(previewFile)}
                prefix={folderPath}
                onUploadComplete={onUploadComplete}
                isDraggingDisabled={false}
                StorageItem={StorageItem}
              />
            </DroppableColumn>
          ) : (
            <div className={styles.columnLoaderContainer} key={dir.fullPath}>
              <Spinner />
            </div>
          );
        })}
      </FlexElement>
    </div>
  );
}
