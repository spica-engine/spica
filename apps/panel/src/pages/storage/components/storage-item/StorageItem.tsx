import {memo} from "react";
import {FlexElement, Icon, type IconName} from "@spica/ui-kit";
import {type DirectoryItem} from "../../../../types/storage";
import styles from "./StorageItem.module.scss";
import { DraggableStorageItem } from "../droppable-item/DroppableItem";
import {splitForMiddleTruncation} from "../../../../utils/middleTruncate";

interface StorageItemProps {
  item: DirectoryItem;
  onFolderClick?: (folderName: string) => void;
  onFileClick: (file?: DirectoryItem) => void;
  isActive: boolean;
}

const ICON_BY_MIME: [RegExp, IconName][] = [
  [/^image\//, "imageMultiple"],
  [/^video\//, "movie"],
  [/^application\/(zip|x-zip-compressed|gzip|x-tar)/, "folderZip"],
  [/^application\/json/, "dataObject"],
  [/^(text\/csv|application\/vnd\.(ms-excel|openxmlformats-officedocument\.spreadsheetml))/, "gridOn"],
  [/^text\//, "notes"],
  [/^application\/pdf/, "article"]
];

export function storageIconFor(type: string | undefined, isFolder: boolean): IconName {
  if (isFolder) return "folder";
  const match = ICON_BY_MIME.find(([regex]) => regex.test(type ?? ""));
  return match ? match[1] : "fileDocument";
}

export const StorageItem = memo(
  ({item, onFolderClick, onFileClick, isActive}: StorageItemProps) => {
    const itemName = item.label || item.name;
    const isFolder = item?.content?.type === "inode/directory";
    const displayName = isFolder ? itemName.slice(0, -1) : itemName;
    const [head, tail] = splitForMiddleTruncation(displayName);
    const handleFolderClick = () => onFolderClick?.(itemName);
    const handleFileClick = () => onFileClick(isActive ? undefined : item);
    const handleClick = isFolder ? handleFolderClick : handleFileClick;
    return (
      <DraggableStorageItem item={item}>
        <FlexElement
          onClick={handleClick}
          onKeyDown={event => {
            if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              handleClick();
            }
          }}
          role="button"
          tabIndex={0}
          title={displayName}
          aria-label={isFolder ? `Open folder ${displayName}` : `Preview ${displayName}`}
          className={`${styles.storageItem} ${isActive ? styles.activeStorageItem : ""}`}
          gap={10}
        >
          <Icon
            name={storageIconFor(item?.content?.type, isFolder)}
            size={14}
            className={styles.storageItemIcon}
          />
          <span className={styles.storageItemText}>
            <span className={styles.storageItemHead}>{head}</span>
            {tail && <span className={styles.storageItemTail}>{tail}</span>}
          </span>
        </FlexElement>
      </DraggableStorageItem>
    );
  }
);
