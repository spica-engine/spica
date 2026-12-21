import React, {useEffect, useMemo} from "react";
import {useNavigate} from "react-router-dom";
import {handleFolderClick, selectCurrentDirectory} from "../../../../store";
import {ROOT_PATH} from "../../../../pages/storage/constants";
import styles from "../Navigation.module.scss";
import storageStyles from "./StorageNavigation.module.scss";
import {FluidContainer, Icon, Text} from "@spica/ui-kit";
import type {NavigationPrefabProps} from "../navigation-registry";
import {useAppDispatch, useAppSelector} from "../../../../store/hook";
import {useGetStorageItemsQuery} from "../../../../store/api/storageApi";
import {useEngine} from "../../../../hooks/useEngine";
import {compileStorageClause, matchesName} from "../../../../utils/storageQuery";
import {naturalCompare} from "../../../../utils/naturalCompare";

const StorageNavigation: React.FC<NavigationPrefabProps> = () => {
  const navigate = useNavigate();
  const dispatch = useAppDispatch();
  const engine = useEngine();
  const currentDirectory = useAppSelector(selectCurrentDirectory);

  useEffect(() => {
    navigate("/storage");
  }, []);

  const folderFilter = useMemo(() => compileStorageClause(engine, matchesName("^[^/]+/$")), [engine]);
  const {data: folderResponse} = useGetStorageItemsQuery(
    {filter: folderFilter ?? undefined, limit: 200, paginate: true},
    {skip: !engine}
  );
  const folders = useMemo(
    () => [...(folderResponse?.data ?? [])].sort((a, b) => naturalCompare(a.name, b.name)),
    [folderResponse]
  );

  const handleRootClick = () => {
    dispatch(
      handleFolderClick({
        folderName: "",
        fullPath: ROOT_PATH,
        directoryDepth: 1,
        wasActive: true,
        isFilteringOrSearching: false
      })
    );
  };

  const handleFolderNavigate = (fullPath: string) => {
    handleRootClick();
    dispatch(
      handleFolderClick({
        folderName: fullPath,
        fullPath,
        directoryDepth: 1,
        wasActive: false,
        isFilteringOrSearching: false
      })
    );
  };

  return (
    <div className={styles.container}>
      <FluidContainer
        dimensionX={"fill"}
        mode={"fill"}
        className={styles.header}
        root={{
          children: (
            <Text dimensionX={"fill"} size="large">
              Storage
            </Text>
          )
        }}
      />

      <nav aria-label="Folders" className={storageStyles.tree}>
        <button
          type="button"
          onClick={handleRootClick}
          className={`${styles.rootItem} ${storageStyles.treeItem}`}
          aria-current={currentDirectory === ROOT_PATH ? "true" : undefined}
        >
          <Icon name="folder" className={styles.rootItemIcon} />
          <Text size="small">/</Text>
        </button>
        {folders.map(folder => {
          const isCurrent = currentDirectory === folder.name || currentDirectory.startsWith(folder.name);
          return (
            <button
              type="button"
              key={folder.name}
              title={folder.name}
              onClick={() => handleFolderNavigate(folder.name)}
              className={`${storageStyles.treeItem} ${storageStyles.childItem} ${
                isCurrent ? storageStyles.treeItemActive : ""
              }`}
              aria-current={isCurrent ? "true" : undefined}
            >
              <Icon name="folder" size="sm" />
              <span className={storageStyles.treeLabel}>{folder.name.slice(0, -1)}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
};

export default StorageNavigation;
