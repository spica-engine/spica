import React, {useCallback, useMemo} from "react";
import {Text} from "@spica/ui-kit";
import {useGetBucketsQuery} from "../../store/api/bucketApi";
import type {BucketType} from "../../store/api/bucketApi";
import Page from "../../components/organisms/page-layout/Page";
import useLocalStorage from "../../hooks/useLocalStorage";
import {
  bucketDataStrategyKey,
  type BucketDataStrategy
} from "../../hooks/useBucketDataStrategy";
import {
  getRelationFieldKeys,
  relationLabelModeMapKey,
  resolveRelationFieldMode,
  seedRelationLabelMap,
  type RelationLabelMode,
  type RelationLabelModeMap
} from "../../components/prefabs/relation-picker/primaryFieldUtils";
import styles from "./DataStrategy.module.scss";
import { idOf } from "../../utils/recordKey";

type RelationFieldToggleProps = {
  fieldKey: string;
  title: string;
  mode: RelationLabelMode;
  onChange: (fieldKey: string, mode: RelationLabelMode) => void;
};

const RelationFieldToggle: React.FC<RelationFieldToggleProps> = React.memo(
  ({fieldKey, title, mode, onChange}) => {
    const selectId = useCallback(() => onChange(fieldKey, "id"), [fieldKey, onChange]);
    const selectPrimary = useCallback(
      () => onChange(fieldKey, "primary"),
      [fieldKey, onChange]
    );

    return (
      <div className={styles.relationField}>
        <span className={styles.fieldName}>{title}</span>
        <div className={styles.segmented} role="group" aria-label={`Relation label for ${title}`}>
          <button
            type="button"
            className={mode === "id" ? styles.active : ""}
            aria-pressed={mode === "id"}
            title="Show the related entry's ID"
            onClick={selectId}
          >
            ID
          </button>
          <button
            type="button"
            className={mode === "primary" ? styles.active : ""}
            aria-pressed={mode === "primary"}
            title="Show the related entry's primary field value"
            onClick={selectPrimary}
          >
            Primary
          </button>
        </div>
      </div>
    );
  }
);

RelationFieldToggle.displayName = "RelationFieldToggle";

type StrategyRowProps = {
  bucket: BucketType;
};

const StrategyRow: React.FC<StrategyRowProps> = React.memo(({bucket}) => {
  const [strategy, setStrategy] = useLocalStorage<BucketDataStrategy>(
    bucketDataStrategyKey(idOf(bucket)!),
    "http"
  );

  const relationFieldKeys = useMemo(
    () => getRelationFieldKeys(bucket.properties),
    [bucket.properties]
  );

  const initialLabelMap = useMemo(
    () => seedRelationLabelMap(idOf(bucket)!, relationFieldKeys),
    [idOf(bucket)!, relationFieldKeys]
  );

  const [labelMap, setLabelMap] = useLocalStorage<RelationLabelModeMap>(
    relationLabelModeMapKey(idOf(bucket)!),
    initialLabelMap
  );

  const selectHttp = useCallback(() => setStrategy("http"), [setStrategy]);
  const selectRealtime = useCallback(() => setStrategy("realtime"), [setStrategy]);

  const setFieldMode = useCallback(
    (fieldKey: string, mode: RelationLabelMode) => {
      setLabelMap({...labelMap, [fieldKey]: mode});
    },
    [labelMap, setLabelMap]
  );

  return (
    <tr className={styles.row}>
      <td className={styles.name}>{bucket.title}</td>
      <td className={styles.strategy}>
        <div className={styles.segmented} role="group" aria-label={`Data strategy for ${bucket.title}`}>
          <button
            type="button"
            className={strategy === "http" ? styles.active : ""}
            aria-pressed={strategy === "http"}
            onClick={selectHttp}
          >
            HTTP
          </button>
          <button
            type="button"
            className={strategy === "realtime" ? styles.active : ""}
            aria-pressed={strategy === "realtime"}
            onClick={selectRealtime}
          >
            Realtime
          </button>
        </div>
      </td>
      <td className={styles.relationLabel}>
        {relationFieldKeys.length > 0 && (
          <div className={styles.relationFields}>
            {relationFieldKeys.map(fieldKey => (
              <RelationFieldToggle
                key={fieldKey}
                fieldKey={fieldKey}
                title={bucket.properties[fieldKey]?.title ?? fieldKey}
                mode={resolveRelationFieldMode(labelMap, fieldKey)}
                onChange={setFieldMode}
              />
            ))}
          </div>
        )}
      </td>
    </tr>
  );
});

StrategyRow.displayName = "StrategyRow";

const DataStrategy = () => {
  const {data: buckets = [], isLoading} = useGetBucketsQuery();

  return (
    <Page title="DATA RETRIEVAL STRATEGY">
      <div className={styles.dataStrategy}>
        <Text className={styles.description}>
          Choose how each bucket loads its data: HTTP fetches on demand, Realtime streams
          live over a WebSocket. Relation label sets what a relation field shows in the
          bucket table: the related entry's ID, or its primary field value.
        </Text>

        {isLoading && <Text>Loading buckets…</Text>}

        {!isLoading && buckets.length === 0 && <Text>No buckets available.</Text>}

        {!isLoading && buckets.length > 0 && (
          <div className={styles.tableScroll}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Bucket</th>
                  <th>Strategy</th>
                  <th title="What relation fields show in the bucket table">
                    Relation label
                    <span className={styles.headerHint}>ID or primary field, per relation field</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {buckets.map(bucket => (
                  <StrategyRow key={idOf(bucket)!} bucket={bucket} />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </Page>
  );
};

export default DataStrategy;
