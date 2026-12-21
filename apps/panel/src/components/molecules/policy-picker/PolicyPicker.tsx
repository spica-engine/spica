import {useId, useMemo, useState} from "react";
import {Button} from "@spica/ui-kit";
import {addPolicies, filterPolicyOptions, removePolicies, type PolicyOption} from "./policyPickerModel";
import styles from "./PolicyPicker.module.scss";

type PolicyPickerProps = {
  options: PolicyOption[];
  value: string[];
  onChange: (ids: string[]) => void;
  disabled?: boolean;
};

const PolicyPicker = ({options, value, onChange, disabled = false}: PolicyPickerProps) => {
  const searchId = useId();
  const [query, setQuery] = useState("");
  const [confirmingSelectAll, setConfirmingSelectAll] = useState(false);

  const selected = useMemo(() => new Set(value), [value]);
  const visible = useMemo(() => filterPolicyOptions(options, query), [options, query]);
  const visibleIds = useMemo(() => visible.map(option => option.id), [visible]);
  const unselectedVisible = visibleIds.filter(id => !selected.has(id)).length;
  const selectedVisible = visibleIds.length - unselectedVisible;
  const isFiltered = query.trim().length > 0;

  const toggle = (id: string) => {
    onChange(selected.has(id) ? removePolicies(value, [id]) : addPolicies(value, [id]));
  };

  const confirmSelectAll = () => {
    onChange(addPolicies(value, visibleIds));
    setConfirmingSelectAll(false);
  };

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <label htmlFor={searchId} className={styles.title}>
          Policies
        </label>
        <span className={styles.counter}>
          {value.length} of {options.length} selected
        </span>
      </div>

      <input
        id={searchId}
        type="search"
        className={styles.search}
        placeholder="Search policies"
        value={query}
        disabled={disabled}
        onChange={e => {
          setQuery(e.target.value);
          setConfirmingSelectAll(false);
        }}
      />

      <ul className={styles.list} aria-label="Policies">
        {visible.length === 0 && (
          <li className={styles.empty}>
            {options.length === 0 ? "No policies available." : "No policies match your search."}
          </li>
        )}
        {visible.map(option => (
          <li key={option.id}>
            <label className={styles.option} title={option.label === option.id ? option.id : `${option.label} (${option.id})`}>
              <input
                type="checkbox"
                checked={selected.has(option.id)}
                disabled={disabled}
                onChange={() => toggle(option.id)}
              />
              <span className={styles.optionLabel}>{option.label}</span>
            </label>
          </li>
        ))}
      </ul>

      {confirmingSelectAll ? (
        <div className={styles.confirm} role="alert">
          <span>
            Grant {unselectedVisible} more {unselectedVisible === 1 ? "policy" : "policies"}
            {isFiltered ? " matching your search" : ""}? This can give full access to the whole project.
          </span>
          <div className={styles.actions}>
            <Button variant="outlined" color="default" className={styles.small} onClick={() => setConfirmingSelectAll(false)}>
              Cancel
            </Button>
            <Button color="danger" className={styles.small} onClick={confirmSelectAll}>
              Grant all
            </Button>
          </div>
        </div>
      ) : (
        <div className={styles.actions}>
          <Button
            variant="outlined"
            color="default"
            className={styles.small}
            disabled={disabled || unselectedVisible === 0}
            onClick={() => setConfirmingSelectAll(true)}
          >
            {isFiltered ? "Select all shown" : "Select all"}
          </Button>
          <Button
            variant="outlined"
            color="default"
            className={styles.small}
            disabled={disabled || selectedVisible === 0}
            onClick={() => onChange(removePolicies(value, visibleIds))}
          >
            {isFiltered ? "Clear shown" : "Clear all"}
          </Button>
        </div>
      )}
    </div>
  );
};

export default PolicyPicker;
