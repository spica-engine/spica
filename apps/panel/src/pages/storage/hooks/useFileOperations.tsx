import type {TypeFile} from "@spica/ui-kit";
import type {TypeDirectories, DirectoryItem} from "src/types/storage";
import {ROOT_PATH} from "../constants";
import {useStorageConverter} from "./useStorageConverter";
import { idOf } from "../../../utils/recordKey";

export function useFileOperations(
  directory: TypeDirectories,
  setDirectory: (dirs: TypeDirectories) => void,
  setPreviewFile: (file: DirectoryItem | undefined) => void
) {
  const {convertData} = useStorageConverter(directory);

  const onUploadComplete = (file: TypeFile & {prefix?: string}) => {
    const {prefix, ...fileWithoutPrefix} = file;
    const convertedFile = convertData([fileWithoutPrefix])?.[0];
    const newDirectories = directory
      .map(dir => {
        if (dir.fullPath === prefix || (!prefix && dir.fullPath === ROOT_PATH)) {
          return {
            ...dir,
            items: dir.items ? [...dir.items, convertedFile] : [convertedFile]
          };
        }
        return dir;
      })
      .filter(Boolean) as TypeDirectories;
    setDirectory(newDirectories);
    if (convertedFile) {
      setPreviewFile(convertedFile as DirectoryItem);
    }
  };

  const onFileReplaced = (updatedFile: TypeFile) => {
    const newDirectories = directory.map(dir => {
      if (dir.items) {
        const updatedItems = dir.items.map(item =>
          idOf(item) === idOf(updatedFile) ? updatedFile : item
        );
        return {
          ...dir,
          items: updatedItems
        };
      }
      return dir;
    });
    setDirectory(newDirectories as TypeDirectories);
    setPreviewFile(updatedFile as DirectoryItem);
  };

  const onFileDeleted = (fileId: string) => {
    const newDirectories = directory.map(dir => {
      if (dir.items) {
        const filteredItems = dir.items.filter(item => idOf(item) !== fileId);
        return {
          ...dir,
          items: filteredItems
        };
      }
      return dir;
    });
    setDirectory(newDirectories as TypeDirectories);
    setPreviewFile(undefined);
  };

  return {
    onUploadComplete,
    onFileReplaced,
    onFileDeleted
  };
}
