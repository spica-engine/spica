
/**
 * @owner Kanan Gasimov
 * email: rio.kenan@gmail.com
 */

import React, { useCallback, useMemo } from 'react'
import { useNavigate, useParams } from 'react-router-dom';
import { Icon, Popover } from '@spica/ui-kit';
import type { CellRendererProps } from '../types';
import RelationPicker from '../../../prefabs/relation-picker/RelationPicker';
import { useBucketLookup } from '../../../../contexts/BucketLookupContext';
import { encodeIdFilterConditions } from '../../../prefabs/filter-panel/filterPanelUtils';
import { extractPrimaryFieldValue, readLegacyRelationLabelMode, relationLabelModeMapKey, resolveRelationFieldMode } from '../../../prefabs/relation-picker/primaryFieldUtils';
import type { RelationLabelModeMap } from '../../../prefabs/relation-picker/primaryFieldUtils';
import useLocalStorage from '../../../../hooks/useLocalStorage';
import { useCellState } from '../useCellSelection';
import { useDraftEditor } from './useDraftEditor';
import { EditorFooter, escapeCancels } from './EditorFooter';
import {emptyCellLabel} from "./cellDisplay";
import styles from './Cells.module.scss';
import { relationValueId } from '../../../../domain/relationTarget';

const cx = (...classes: (string | false | undefined)[]) => classes.filter(Boolean).join(' ');

const MAX_CHIPS = 2;

type RelationItem = { id: string; label: string | null };

export const RelationCell: React.FC<CellRendererProps> = ({
  value,
  onChange,
  property,
  propertyKey,
  rowId,
}) => {
  const { isSelected, isEditing, select, requestEdit, exitEdit } = useCellState(rowId, propertyKey);
  const bucketLookup = useBucketLookup();
  const navigate = useNavigate();
  const relatedBucketId = property.bucketId;
  const relatedKeyField = relatedBucketId ? bucketLookup.getBucketKeyField(relatedBucketId) : undefined;
  const isMany = property.relationType === 'onetomany';

  const { bucketId: viewedBucketId } = useParams<{ bucketId: string }>();
  const [relationLabelMap] = useLocalStorage<RelationLabelModeMap>(
    relationLabelModeMapKey(viewedBucketId ?? ''),
    {}
  );
  const relationLabelMode =
    relationLabelMap?.[propertyKey] ??
    readLegacyRelationLabelMode(viewedBucketId ?? '') ??
    resolveRelationFieldMode(relationLabelMap, propertyKey);

  const items: RelationItem[] = useMemo(() => {
    if (!relatedBucketId || value == null) return [];
    const raw: any[] = Array.isArray(value) ? value : [value];
    const relatedProperties = bucketLookup.getBucketProperties(relatedBucketId);
    const relatedPrimaryKey = bucketLookup.getBucketPrimaryKey(relatedBucketId);
    return raw
      .map((entry): RelationItem | null => {
        if (entry == null || entry === '') return null;
        if (typeof entry === 'string' || typeof entry === 'number') {
          const id = String(entry);
          return { id, label: bucketLookup.getRelationLabel(relatedBucketId, id) };
        }
        if (typeof entry === 'object') {
          const id = entry.kind === 'id' ? entry.id : relationValueId(entry, relatedKeyField);
          if (!id) return null;
          let label: string | null = entry.label ?? null;
          if (!label && relatedProperties) {
            label = extractPrimaryFieldValue(entry, relatedProperties, relatedPrimaryKey, relatedKeyField) || null;
          }
          if (label) bucketLookup.setRelationLabel(relatedBucketId, String(id), label);
          return { id: String(id), label: label ?? bucketLookup.getRelationLabel(relatedBucketId, String(id)) };
        }
        return null;
      })
      .filter((item): item is RelationItem => item !== null);
  }, [value, relatedBucketId, bucketLookup, relatedKeyField]);

  const itemText = useCallback(
    (item: RelationItem) => (relationLabelMode === 'id' ? item.id : item.label || item.id),
    [relationLabelMode]
  );

  const { draft, setDraft, save, cancel } = useDraftEditor<RelationItem[]>(
    isEditing,
    () => items,
    next => {
      const nextIds = next.map(item => item.id);
      const currentIds = items.map(item => item.id);
      if (nextIds.join(',') === currentIds.join(',')) return;
      onChange(isMany ? nextIds : nextIds[0] ?? null);
    },
    exitEdit
  );

  const handlePick = useCallback(
    (selection: any) => {
      const id = typeof selection === 'string' ? selection : selection?.id;
      if (!id) return;
      const picked: RelationItem = { id: String(id), label: selection?.label ?? null };
      if (!isMany) {
        setDraft([picked]);
        return;
      }
      const exists = draft.some(item => item.id === picked.id);
      setDraft(exists ? draft.filter(item => item.id !== picked.id) : [...draft, picked]);
    },
    [draft, isMany, setDraft]
  );

  const navigateToRelated = useCallback(
    (e: React.MouseEvent, id: string) => {
      e.stopPropagation();
      if (!relatedBucketId) return;
      const filter = encodeURIComponent(encodeIdFilterConditions(id, relatedKeyField));
      navigate(`/bucket/${relatedBucketId}?filter=${filter}`);
    },
    [navigate, relatedBucketId, relatedKeyField]
  );

  if (!relatedBucketId) {
    return <span className={styles.readDisplay}>No related bucket</span>;
  }

  const visible = items.slice(0, MAX_CHIPS);
  const hidden = items.length - visible.length;

  return (
    <Popover
      open={isEditing}
      onClose={() => save()}
      content={
        <div
          className={cx(styles.complexEditorPopover, styles.relationEditorPopover)}
          onClick={e => e.stopPropagation()}
          onKeyDown={escapeCancels(cancel)}
        >
          <div className={styles.relationSelection}>
            {draft.length === 0 && <span className={styles.editorHint}>Nothing linked</span>}
            {draft.map(item => (
              <span key={item.id} className={styles.relationChip} title={item.id}>
                <span className={styles.cellText}>{itemText(item)}</span>
                <button
                  type="button"
                  className={styles.relationChipRemove}
                  aria-label={`Unlink ${itemText(item)}`}
                  onClick={() => setDraft(draft.filter(entry => entry.id !== item.id))}
                >
                  <Icon name="close" size={10} />
                </button>
              </span>
            ))}
          </div>
          <RelationPicker
            bucketId={relatedBucketId}
            onSelect={handlePick}
            onCancel={cancel}
            currentValue={draft[0]?.id}
            selectedIds={draft.map(item => item.id)}
            hideCancel
          />
          <EditorFooter
            hint={isMany ? 'Click entries to link or unlink them' : 'Click an entry to link it'}
            onSave={save}
            onCancel={cancel}
          />
        </div>
      }
      containerProps={{ dimensionX: "fill", dimensionY: "fill", className: styles.cellShellContainer }}
      childrenProps={{dimensionX: "fill", dimensionY: "fill", ...emptyCellLabel(value, propertyKey)}}
    >
      <span
        className={cx(styles.readDisplay, styles.arrayReadDisplay, isSelected && styles.cellSelected)}
        title={items.length ? items.map(itemText).join('\n') : undefined}
        onClick={e => {
          e.stopPropagation();
          select();
        }}
        onDoubleClick={e => {
          e.stopPropagation();
          requestEdit();
        }}
      >
        {visible.map(item => (
          <span
            key={item.id}
            className={cx(styles.arrayBadge, styles.relationLink)}
            title={`Go to ${itemText(item)}`}
            onClick={e => navigateToRelated(e, item.id)}
          >
            {itemText(item)}
          </span>
        ))}
        {hidden > 0 && <span className={styles.arrayBadgeMore}>+{hidden}</span>}
        <button
          type="button"
          className={styles.relationEditButton}
          title="Edit relation"
          onClick={e => {
            e.stopPropagation();
            requestEdit();
          }}
        >
          <Icon name="pencil" size={12} />
        </button>
      </span>
    </Popover>
  );
}
