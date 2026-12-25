import React, { useState, useCallback, useMemo } from 'react';
import type { FilterField, FilterConditionRow } from './types';
import { operatorsFor, defaultOperatorFor, operatorNeedsValue, conditionsToMongoFilter, isConditionActive, formatConditionValue, parseRelationIds, formatGeoCircle } from './filterPanelUtils';
import styles from './FilterPanel.module.scss';
import { StringInput, NumberInput, DateInput, BooleanInput, EnumInput, Popover, Select } from '@spica/ui-kit';
import { useEngine } from '../../../hooks/useEngine';
import RelationPicker from '../relation-picker/RelationPicker';

interface FilterPanelProps {
  fields: FilterField[];
  /** Applied conditions to pre-fill the rows with when (re)opened. */
  initialConditions?: FilterConditionRow[];
  onApply: (filter: Record<string, any> | null, conditions: FilterConditionRow[]) => void;
  onClear: () => void;
  onRequestClose?: () => void;
  className?: string;
}

const createEmptyCondition = (): FilterConditionRow => ({
  id: crypto.randomUUID(),
  logicalOp: 'AND',
  field: '',
  operator: 'contains',
  value: '',
});

// Field type icons (inline SVG paths)
const FieldTypeIcon = ({ type }: { type: string }) => {
  switch (type) {
    case 'number':
    case 'bigint':
      return (
        <svg width="12" height="12" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
          <line x1="4" y1="9" x2="20" y2="9" /><line x1="4" y1="15" x2="20" y2="15" />
          <line x1="10" y1="3" x2="8" y2="21" /><line x1="16" y1="3" x2="14" y2="21" />
        </svg>
      );
    case 'date':
      return (
        <svg width="12" height="12" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
          <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
          <line x1="16" y1="2" x2="16" y2="6" /><line x1="8" y1="2" x2="8" y2="6" />
          <line x1="3" y1="10" x2="21" y2="10" />
        </svg>
      );
    case 'boolean':
      return (
        <svg width="12" height="12" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
          <rect x="1" y="5" width="22" height="14" rx="7" ry="7" />
          <circle cx="16" cy="12" r="3" fill="currentColor" />
        </svg>
      );
    case 'enum':
      return (
        <svg width="12" height="12" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
          <line x1="8" y1="6" x2="21" y2="6" /><line x1="8" y1="12" x2="21" y2="12" />
          <line x1="8" y1="18" x2="21" y2="18" /><line x1="3" y1="6" x2="3.01" y2="6" />
          <line x1="3" y1="12" x2="3.01" y2="12" /><line x1="3" y1="18" x2="3.01" y2="18" />
        </svg>
      );
    case 'id':
      return (
        <svg width="12" height="12" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
          <line x1="4" y1="9" x2="20" y2="9" /><line x1="4" y1="15" x2="20" y2="15" />
          <line x1="10" y1="3" x2="8" y2="21" /><line x1="14" y1="3" x2="12" y2="21" />
        </svg>
      );
    case 'relation':
      return (
        <svg width="12" height="12" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
          <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
          <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
        </svg>
      );
    case 'array':
      return (
        <svg width="12" height="12" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
          <path d="M8 4H5v16h3" /><path d="M16 4h3v16h-3" />
        </svg>
      );
    case 'file':
      return (
        <svg width="12" height="12" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><polyline points="14 2 14 8 20 8" />
        </svg>
      );
    case 'location':
      return (
        <svg width="12" height="12" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
          <path d="M21 10c0 7-9 13-9 13S3 17 3 10a9 9 0 0 1 18 0z" /><circle cx="12" cy="10" r="3" />
        </svg>
      );
    case 'json':
      return (
        <svg width="12" height="12" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
          <path d="M8 3H7a2 2 0 0 0-2 2v5a2 2 0 0 1-2 2 2 2 0 0 1 2 2v5a2 2 0 0 0 2 2h1" />
          <path d="M16 21h1a2 2 0 0 0 2-2v-5a2 2 0 0 1 2-2 2 2 0 0 1-2-2V5a2 2 0 0 0-2-2h-1" />
        </svg>
      );
    default: // string
      return (
        <svg width="12" height="12" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
          <polyline points="4 7 4 4 20 4 20 7" />
          <line x1="9" y1="20" x2="15" y2="20" />
          <line x1="12" y1="4" x2="12" y2="20" />
        </svg>
      );
  }
};


const CloseIcon = ({ size = 13 }: { size?: number }) => (
  <svg width={size} height={size} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.2">
    <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
  </svg>
);

const CheckIcon = () => (
  <svg width="11" height="11" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
    <polyline points="20 6 9 17 4 12" />
  </svg>
);

const PlusIcon = () => (
  <svg width="12" height="12" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
    <line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" />
  </svg>
);

// Multi-select relation value editor: reuses the RelationPicker to pick related
// entries, storing their ids as a comma-separated string in the condition value.
const RelationValueInput: React.FC<{
  bucketId?: string;
  value: string;
  onChange: (value: string) => void;
}> = ({ bucketId, value, onChange }) => {
  const [open, setOpen] = useState(false);
  const ids = useMemo(() => parseRelationIds(value), [value]);

  const addId = useCallback((id: string) => {
    if (!id || ids.includes(id)) return;
    onChange([...ids, id].join(','));
  }, [ids, onChange]);

  const removeId = useCallback((id: string) => {
    onChange(ids.filter(existing => existing !== id).join(','));
  }, [ids, onChange]);

  const handleSelect = useCallback((selection: any) => {
    const id = typeof selection === 'string' ? selection : selection?.id;
    if (id) addId(id);
  }, [addId]);

  return (
    <div className={styles.relValueWrap}>
      {ids.map(id => (
        <span key={id} className={styles.relChip} title={id}>
          <span className={styles.relChipId}>{id}</span>
          <span
            className={styles.relChipRm}
            role="button"
            tabIndex={0}
            onClick={() => removeId(id)}
            onKeyDown={e => e.key === 'Enter' && removeId(id)}
          >
            <CloseIcon size={10} />
          </span>
        </span>
      ))}
      <Popover
        open={open}
        onClose={() => setOpen(false)}
        content={
          <div className={styles.relPickerPopover} onClick={e => e.stopPropagation()}>
            <RelationPicker
              bucketId={bucketId}
              onSelect={handleSelect}
              onCancel={() => setOpen(false)}
            />
          </div>
        }
      >
        <button
          type="button"
          className={styles.relAddBtn}
          onClick={() => setOpen(true)}
          disabled={!bucketId}
        >
          <PlusIcon />
          {ids.length ? 'Add more' : 'Select entries'}
        </button>
      </Popover>
    </div>
  );
};

// "Within distance of" editor: latitude, longitude and a radius in km, kept as "lat,lng,km".
const GeoValueInput: React.FC<{ value: string; onChange: (value: string) => void }> = ({ value, onChange }) => {
  const [lat = '', lng = '', km = ''] = value.split(',');
  const update = (index: number, next: string) => {
    const parts = [lat, lng, km];
    parts[index] = next;
    onChange(formatGeoCircle({ lat: parts[0] as any, lng: parts[1] as any, km: parts[2] as any }));
  };
  const box = (index: number, label: string, placeholder: string, current: string, step: string) => (
    <label className={styles.geoField}>
      <span className={styles.geoLabel}>{label}</span>
      <input
        className={styles.geoInput}
        type="number"
        inputMode="decimal"
        step={step}
        value={current}
        placeholder={placeholder}
        aria-label={label}
        onChange={e => update(index, e.target.value)}
      />
    </label>
  );
  return (
    <div className={styles.geoValue}>
      {box(0, 'Lat', '41.01', lat, 'any')}
      {box(1, 'Lng', '28.98', lng, 'any')}
      {box(2, 'km', '5', km, 'any')}
    </div>
  );
};

const UNGROUPED = 'Fields';

const FilterPanel: React.FC<FilterPanelProps> = ({
  fields,
  initialConditions,
  onApply,
  onClear,
  onRequestClose,
  className,
}) => {
  const [conditions, setConditions] = useState<FilterConditionRow[]>(() =>
    initialConditions && initialConditions.length ? initialConditions : [createEmptyCondition()]
  );

  const engine = useEngine();
  const fieldMap = useMemo(() => new Map(fields.map(f => [f.key, f])), [fields]);

  // Top-level fields first, then one group per object whose inner fields are filterable.
  const fieldGroups = useMemo(() => {
    const groups = new Map<string, { label: string; value: string }[]>();
    for (const f of fields) {
      const group = f.group ?? UNGROUPED;
      if (!groups.has(group)) groups.set(group, []);
      // Full path as the label, so the picker shows "profile › address › geo" once chosen
      // and searching for a parent name finds its fields.
      groups.get(group)!.push({ label: f.label, value: f.key });
    }
    return [...groups.entries()].map(([label, items]) => ({ label, items }));
  }, [fields]);

  const activeCount = useMemo(() => conditions.filter(isConditionActive).length, [conditions]);

  const handleFieldChange = useCallback((id: string, fieldKey: string) => {
    const field = fieldMap.get(fieldKey);
    const newOperator = defaultOperatorFor(field, engine);
    const isBoolean = field?.type === 'boolean' || (field?.type === 'array' && field.itemType === 'boolean');
    const defaultValue = isBoolean ? 'true' : '';
    setConditions(prev =>
      prev.map(c => c.id === id ? { ...c, field: fieldKey, operator: newOperator, value: defaultValue } : c)
    );
  }, [fieldMap, engine]);

  const handleOperatorChange = useCallback((id: string, operator: string) => {
    setConditions(prev =>
      prev.map(c => c.id === id ? { ...c, operator, value: operatorNeedsValue(operator) ? c.value : '' } : c)
    );
  }, []);

  const handleValueChange = useCallback((id: string, value: string) => {
    setConditions(prev => prev.map(c => c.id === id ? { ...c, value } : c));
  }, []);

  const handleLogicToggle = useCallback((id: string) => {
    setConditions(prev =>
      prev.map(c => c.id === id ? { ...c, logicalOp: c.logicalOp === 'AND' ? 'OR' : 'AND' } : c)
    );
  }, []);

  const handleRemove = useCallback((id: string) => {
    setConditions(prev => prev.length <= 1 ? [createEmptyCondition()] : prev.filter(c => c.id !== id));
  }, []);

  const handleAdd = useCallback(() => {
    setConditions(prev => [...prev, createEmptyCondition()]);
  }, []);

  const handleApply = useCallback(() => {
    onApply(conditionsToMongoFilter(conditions, fields), conditions);
    onRequestClose?.();
  }, [conditions, fields, onApply, onRequestClose]);

  const handleClear = useCallback(() => {
    setConditions([createEmptyCondition()]);
    onClear();
    onRequestClose?.();
  }, [onClear, onRequestClose]);

  const handleRemoveTag = useCallback((id: string) => {
    const next = conditions.filter(c => c.id !== id);
    const newConditions = next.length ? next : [createEmptyCondition()];
    setConditions(newConditions);
    onApply(conditionsToMongoFilter(newConditions, fields), newConditions);
  }, [conditions, fields, onApply]);

  const activeTags = useMemo(() => conditions.filter(isConditionActive), [conditions]);

  const panelClass = [
    styles.filterPanel,
    className ?? '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={panelClass}>
      {/* Header */}
      <div className={styles.fpHead}>
        <div className={styles.fpHeadLeft}>
          <span className={styles.fpHeadTitle}>Filters</span>
          {activeCount > 0 && <span className={styles.fpHeadCount}>{activeCount}</span>}
        </div>
        <div className={styles.fpHeadActions}>
          <button className={styles.fpClearBtn} onClick={handleClear} type="button">
            <CloseIcon size={11} />
            Clear
          </button>
          <button className={styles.fpApplyBtn} onClick={handleApply} type="button">
            <CheckIcon />
            Apply
          </button>
        </div>
      </div>

      {/* Rows */}
      <div className={styles.fpRows}>
        {conditions.map((condition, index) => {
          const field = condition.field ? fieldMap.get(condition.field) : undefined;
          const operators = operatorsFor(field, engine);
          // Values typed for an array condition use the input for the array's item type.
          const valueType = field?.type === 'array' ? field.itemType ?? 'string' : field?.type;
          const showValueInput = operatorNeedsValue(condition.operator);

          return (
            <div
              key={condition.id}
              className={`${styles.filterRow} ${field?.type === 'location' && showValueInput ? styles.filterRowGeo : ''}`}
            >
              {/* Logic badge or spacer */}
              {index === 0 ? (
                <div />
              ) : (
                <button
                  className={`${styles.logicBadge} ${condition.logicalOp === 'OR' ? styles.logicOr : ''}`}
                  onClick={() => handleLogicToggle(condition.id)}
                  type="button"
                  title="Click to toggle AND / OR"
                >
                  {condition.logicalOp}
                </button>
              )}

              {/* Field select */}
              <Select
                aria-label="Filter field"
                className={styles.fSelect}
                popupClassName={styles.selectPopup}
                dimensionX="fill"
                dimensionY={32}
                prefix={{
                  children: <FieldTypeIcon type={field?.type ?? 'string'} />,
                  className: styles.fSelectIcon,
                  alignment: 'center',
                  dimensionX: 'hug',
                }}
                searchable={fields.length > 8}
                searchLabel="Search fields"
                placeholder="Select field…"
                groups={fieldGroups.length > 1 ? fieldGroups : undefined}
                options={fieldGroups.length > 1 ? undefined : fieldGroups[0]?.items ?? []}
                value={condition.field || undefined}
                onChange={v => handleFieldChange(condition.id, String(v))}
              />

              {/* Operator select */}
              <Select
                aria-label="Filter operator"
                className={styles.opSelect}
                popupClassName={styles.selectPopup}
                dimensionX="fill"
                dimensionY={32}
                options={operators}
                value={condition.operator}
                onChange={v => handleOperatorChange(condition.id, String(v))}
                disabled={!condition.field}
              />

              {/* Value input */}
              <div className={!showValueInput ? styles.valInputHidden : undefined}>
                {field?.type === 'relation' ? (
                  <RelationValueInput
                    bucketId={field.relationBucketId}
                    value={condition.value}
                    onChange={v => handleValueChange(condition.id, v)}
                  />
                ) : field?.type === 'location' ? (
                  <GeoValueInput
                    value={condition.value}
                    onChange={v => handleValueChange(condition.id, v)}
                  />
                ) : field?.type === 'json' ? (
                  <StringInput
                    value={condition.value}
                    onChange={v => handleValueChange(condition.id, v)}
                    inputProps={{ placeholder: 'key or nested.key', 'aria-label': 'JSON key' } as any}
                    className={styles.compactInput}
                  />
                ) : valueType === 'boolean' ? (
                  <BooleanInput
                    checked={condition.value !== 'false'}
                    onChange={checked => handleValueChange(condition.id, checked ? 'true' : 'false')}
                    className={styles.compactInput}
                  />
                ) : field?.type === 'enum' ? (
                  <EnumInput
                    label="Value"
                    options={(field.enumOptions ?? []).map(o => ({ label: o.label, value: String(o.value) }))}
                    value={condition.value}
                    onChange={v => handleValueChange(condition.id, String(v))}
                    className={styles.compactInput}
                  />
                ) : valueType === 'number' ? (
                  <NumberInput
                    value={condition.value !== '' ? Number(condition.value) : undefined}
                    onChange={v => handleValueChange(condition.id, v === undefined ? '' : String(v))}
                    inputProps={{ disabled: !condition.field }}
                    className={styles.compactInput}
                  />
                ) : valueType === 'date' ? (
                  <div className={`${styles.compactInput} ${styles.dateInput}`}>
                    <DateInput
                      placeholder="Select date"
                      value={condition.value || null}
                      onChange={d => handleValueChange(condition.id, d ? d.toISOString() : '')}
                      datePickerProps={{showTime: true, format: "YYYY-MM-DD HH:mm:ss"}}
                    />
                  </div>
                ) : (
                  <StringInput
                    value={condition.value}
                    onChange={v => handleValueChange(condition.id, v)}
                    inputProps={{ disabled: !condition.field, placeholder: condition.field ? 'Enter value…' : 'Select a field first' }}
                    className={styles.compactInput}
                  />
                )}
              </div>

              {/* Remove button */}
              <button
                className={styles.rowRmBtn}
                onClick={() => handleRemove(condition.id)}
                type="button"
                aria-label="Remove condition"
              >
                <CloseIcon size={13} />
              </button>
            </div>
          );
        })}
      </div>

      {/* Footer: add condition + active tags */}
      <div className={styles.fpAddRow}>
        <button className={styles.fpAddBtn} onClick={handleAdd} type="button">
          <PlusIcon />
          Add Condition
        </button>

        {activeTags.length > 0 && (
          <div className={styles.filterTagsRow}>
            {activeTags.map(tag => {
              const f = fieldMap.get(tag.field);
              const displayVal = formatConditionValue(tag, f);
              return (
                <div key={tag.id} className={styles.filterTag}>
                  <span className={styles.filterTagField}>{f?.label ?? tag.field}</span>
                  <span className={styles.filterTagOp}>
                    {operatorsFor(f, engine).find(op => op.value === tag.operator)?.label ?? tag.operator}
                  </span>
                  {displayVal && <span className={styles.filterTagVal}>{displayVal}</span>}
                  <span
                    className={styles.filterTagRm}
                    onClick={() => handleRemoveTag(tag.id)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={e => e.key === 'Enter' && handleRemoveTag(tag.id)}
                  >
                    <CloseIcon size={11} />
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

export default FilterPanel;
