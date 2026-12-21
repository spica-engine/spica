import {cx, InfiniteList, useEscapeKey, type TypeBaseInputProps, type TypeFluidContainer, type TypeLabeledValue} from "@spica/ui-kit";
import React, {
  memo,
  useCallback,
  useEffect,
  useId,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from "react";
import styles from "./RelationInput.module.scss";
import type { TypeRelationSelect } from "./relation-select/RelationSelect";
import debounce from "lodash/debounce";

/**
 * Calls an option loader if the consumer passed one. A relation rendered without loaders
 * (for example nested inside an object input) used to throw "getOptions is not a function"
 * during render and take the whole page down; now it just shows no options.
 */
const callLoader = <A extends unknown[]>(
  loader: ((...args: A) => Promise<TypeLabeledValue[]>) | undefined,
  ...args: A
): Promise<TypeLabeledValue[]> =>
  typeof loader === "function"
    ? Promise.resolve(loader(...args)).then((result) => (Array.isArray(result) ? result : []))
    : Promise.resolve([]);

export type RelationType = "onetoone" | "onetomany";

export type TypeRelationInput<T = TypeLabeledValue> = {
  label: string;
  description?: string;
  value?: T | T[];
  onChange?: (value: T[]) => void;
  selectProps?: TypeRelationSelect & TypeFluidContainer;
  inputContainerClassName?: string;
  getOptions: () => Promise<TypeLabeledValue[]>;
  loadMoreOptions: () => Promise<TypeLabeledValue[]>;
  searchOptions: (value: string) => Promise<TypeLabeledValue[]>;
  totalOptionsLength: number;
  multiple?: boolean;
  externalDropdownRef?: React.RefObject<HTMLDivElement>;
  /** Show the small "relation" type badge next to the label (hidden by default). */
  showTypeBadge?: boolean;
  /** Show the "1 / ∞" cardinality pills. Hide them when the host already states the relation type. */
  showModeDisplay?: boolean;
} & Omit<TypeBaseInputProps, "children">;

const SEARCH_DEBOUNCE_MS = 300;

const RelationInput = <T extends TypeLabeledValue>({
  label,
  description,
  value,
  onChange,
  selectProps,
  getOptions,
  loadMoreOptions,
  searchOptions,
  totalOptionsLength,
  multiple = false,
  externalDropdownRef,
  disabled = false,
  errorMessage,
  showTypeBadge = false,
  showModeDisplay = true,
}: TypeRelationInput<T>) => {
  const rawId = useId();
  const scrollContainerId = rawId.replace(/:/g, "");
  const labelId = `${scrollContainerId}-label`;
  const summaryId = `${scrollContainerId}-summary`;
  const listboxId = `${scrollContainerId}-listbox`;
  const helperId = `${scrollContainerId}-helper`;
  const optionId = (index: number) => `${scrollContainerId}-option-${index}`;
  // Options fetched on mount are fresh: the first open must not fetch them again.
  const freshOptionsRef = useRef(false);
  const [activeIndex, setActiveIndex] = useState(-1);

  const containerRef = useRef<HTMLDivElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const [isOpen, setIsOpen] = useState(false);
  const [options, setOptions] = useState<TypeLabeledValue[]>([]);
  const [searchValue, setSearchValue] = useState("");
  const [selected, setSelected] = useState<TypeLabeledValue[]>(() => {
    if (!value) return [];
    return Array.isArray(value)
      ? [...(value as TypeLabeledValue[])]
      : [value as TypeLabeledValue];
  });

  useEffect(() => {
    if (value === undefined || value === null) return;
    setSelected(
      Array.isArray(value)
        ? [...(value as TypeLabeledValue[])]
        : [value as TypeLabeledValue]
    );
  }, [value]);

  useEffect(() => {
    freshOptionsRef.current = true;
    callLoader(getOptions).then(setOptions);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (isOpen) {
      const timer = setTimeout(() => searchInputRef.current?.focus(), 60);
      return () => clearTimeout(timer);
    }
  }, [isOpen]);

  useEffect(() => {
    const onMouseDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    if (isOpen) document.addEventListener("mousedown", onMouseDown);
    return () => document.removeEventListener("mousedown", onMouseDown);
  }, [isOpen]);

  // Escape closes only the top-most overlay (e.g. not the Modal this input lives in).
  useEscapeKey(isOpen, () => setIsOpen(false));

  useEffect(() => {
    if (!isOpen) setActiveIndex(-1);
  }, [isOpen]);

  useImperativeHandle(
    externalDropdownRef ?? { current: null },
    () => dropdownRef.current as HTMLDivElement
  );

  const debouncedSearch = useMemo(
    () =>
      debounce((v: string) => {
        callLoader(searchOptions, v).then(setOptions);
      }, SEARCH_DEBOUNCE_MS),
    [searchOptions]
  );

  useEffect(() => {
    return () => debouncedSearch.cancel();
  }, [debouncedSearch]);

  const handleToggle = useCallback(() => {
    if (disabled) return;
    if (!isOpen) {
      const hadSearch = searchValue !== "";
      setSearchValue("");
      if (freshOptionsRef.current && !hadSearch) {
        freshOptionsRef.current = false;
      } else {
        callLoader(getOptions).then(setOptions);
      }
    }
    setIsOpen(!isOpen);
  }, [disabled, getOptions, isOpen, searchValue]);

  const handleSearchChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const v = e.target.value;
      setSearchValue(v);
      setActiveIndex(-1);
      freshOptionsRef.current = false;
      debouncedSearch(v);
    },
    [debouncedSearch]
  );

  const isOptionSelected = useCallback(
    (option: TypeLabeledValue) =>
      selected.some((s) => String(s.value) === String(option.value)),
    [selected]
  );

  const handleSelect = useCallback(
    (option: TypeLabeledValue) => {
      let next: TypeLabeledValue[];
      if (multiple) {
        if (isOptionSelected(option)) {
          next = selected.filter((s) => String(s.value) !== String(option.value));
        } else {
          next = [...selected, option];
        }
      } else {
        next = [option];
        setIsOpen(false);
      }
      setSelected(next);
      onChange?.(next as T[]);
    },
    [multiple, selected, isOptionSelected, onChange]
  );

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!options.length) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((i) => Math.min(options.length - 1, i + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((i) => Math.max(0, i - 1));
    } else if (e.key === "Enter" && activeIndex >= 0 && options[activeIndex]) {
      e.preventDefault();
      handleSelect(options[activeIndex]);
    }
  };

  useEffect(() => {
    if (activeIndex < 0) return;
    document.getElementById(optionId(activeIndex))?.scrollIntoView?.({ block: "nearest" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeIndex]);

  const handleRemove = useCallback(
    (option: TypeLabeledValue, e: React.MouseEvent) => {
      e.stopPropagation();
      const next = selected.filter((s) => String(s.value) !== String(option.value));
      setSelected(next);
      onChange?.(next as T[]);
    },
    [selected, onChange]
  );

  const handleClear = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation();
      setSelected([]);
      onChange?.([] as T[]);
    },
    [onChange]
  );

  const handleLoadMore = useCallback(() => {
    callLoader(loadMoreOptions).then((more) => setOptions((prev) => [...prev, ...more]));
  }, [loadMoreOptions]);

  const placeholder = selectProps?.placeholder ?? "Select\u2026";
  const summary = selected.length ? selected.map((s) => s.label).join(", ") : placeholder;

  return (
    <div
      ref={containerRef}
      className={cx(styles.relationInput, disabled && styles.disabled)}
      role="group"
      aria-labelledby={label ? labelId : undefined}
      aria-disabled={disabled || undefined}
    >
      {/* Consumers that render their own label pass label="": skip the row entirely
          instead of leaving a lone icon above the input. */}
      {(label || showTypeBadge) && (
        <div className={styles.fieldLabel}>
          <span className={styles.fieldName} id={labelId}>
            <svg width="12" height="12" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <polyline points="4 7 4 4 20 4 20 7" />
              <line x1="9" y1="20" x2="15" y2="20" />
              <line x1="12" y1="4" x2="12" y2="20" />
            </svg>
            {label}
          </span>
          {showTypeBadge && <span className={styles.fieldTypeBadge}>relation</span>}
        </div>
      )}

      {/* The whole row toggles on mouse click; the focusable control is the toggle button
          below, so the tag/clear buttons are not nested inside another interactive element. */}
      <div
        className={cx(styles.trigger, isOpen && styles.triggerOpen, errorMessage && styles.triggerError)}
        onClick={handleToggle}
      >
        <div className={styles.triggerIcon} aria-hidden="true">
          <svg width="15" height="15" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
            <circle cx="18" cy="18" r="3" />
            <circle cx="6" cy="6" r="3" />
            <circle cx="6" cy="18" r="3" />
            <line x1="6" y1="9" x2="6" y2="15" />
            <path d="M18 15V9a3 3 0 0 0-3-3H9" />
          </svg>
        </div>

        <div className={styles.triggerBody}>
          <span id={summaryId} className={styles.srOnly}>
            {summary}
          </span>
          {selected.length === 0 ? (
            <span className={styles.placeholder} aria-hidden="true">
              {placeholder}
            </span>
          ) : (
            selected.map((item, index) => (
              // Index suffix keeps keys unique even if a consumer passes items without
              // distinct values; duplicate keys leave orphaned chips in the DOM.
              <span key={`${String(item.value)}-${index}`} className={styles.tag} title={String(item.label ?? "")}>
                <span className={styles.tagLabel}>{item.label}</span>
                <button
                  type="button"
                  className={styles.tagRemove}
                  onClick={(e) => handleRemove(item, e)}
                  aria-label={`Remove ${item.label}`}
                  disabled={disabled}
                >
                  <svg width="10" height="10" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
                    <line x1="18" y1="6" x2="6" y2="18" />
                    <line x1="6" y1="6" x2="18" y2="18" />
                  </svg>
                </button>
              </span>
            ))
          )}
        </div>

        {showModeDisplay && (
          <div className={styles.modeDisplay} aria-hidden="true">
            <span className={cx(styles.modePill, !multiple && styles.modePillActive)}>1</span>
            <span className={cx(styles.modePill, multiple && styles.modePillActive)}>&#8734;</span>
          </div>
        )}

        <div className={styles.triggerActions}>
          {selected.length > 0 && (
            <button
              className={styles.clearBtn}
              onClick={handleClear}
              title="Clear"
              type="button"
              aria-label="Clear selection"
              disabled={disabled}
            >
              <svg width="13" height="13" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
                <polyline points="3 6 5 6 21 6" />
                <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
              </svg>
            </button>
          )}
          <button
            type="button"
            className={styles.toggleBtn}
            aria-haspopup="listbox"
            aria-expanded={isOpen}
            aria-controls={isOpen ? listboxId : undefined}
            aria-labelledby={`${labelId} ${summaryId}`}
            aria-describedby={errorMessage || description ? helperId : undefined}
            aria-disabled={disabled || undefined}
            tabIndex={disabled ? -1 : 0}
            onClick={(e) => {
              e.stopPropagation();
              handleToggle();
            }}
          >
            <svg
              className={cx(styles.chevron, isOpen && styles.chevronOpen)}
              width="14" height="14" fill="none" viewBox="0 0 24 24"
              stroke="currentColor" strokeWidth="2.5" aria-hidden="true"
            >
              <polyline points="6 9 12 15 18 9" />
            </svg>
          </button>
        </div>
      </div>

      {isOpen && (
        <div className={styles.dropdown} ref={dropdownRef}>
          <div className={styles.search}>
            <svg className={styles.searchIcon} width="14" height="14" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
              <circle cx="11" cy="11" r="8" />
              <path d="M21 21l-4.35-4.35" />
            </svg>
            <input
              ref={searchInputRef}
              className={styles.searchInput}
              type="text"
              role="combobox"
              aria-label={`Search ${label}`}
              aria-expanded
              aria-controls={listboxId}
              aria-autocomplete="list"
              aria-activedescendant={activeIndex >= 0 ? optionId(activeIndex) : undefined}
              placeholder="Search"
              value={searchValue}
              onChange={handleSearchChange}
              onKeyDown={handleSearchKeyDown}
              autoComplete="off"
            />
          </div>

          {options.length === 0 && <div className={styles.empty}>No results found</div>}
          <div
            className={styles.results}
            id={scrollContainerId}
            // Scrollable region must be keyboard focusable.
            tabIndex={options.length ? 0 : -1}
          >
            <div
              role="listbox"
              id={listboxId}
              aria-labelledby={labelId}
              aria-multiselectable={multiple || undefined}
            >
              {options.length > 0 && (
                <InfiniteList
                  dataLength={options.length}
                  next={handleLoadMore}
                  hasMore={options.length < totalOptionsLength}
                  loader={
                    <div className={styles.loading} role="status">
                      <svg className={styles.spinner} width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                        <path d="M12 2a10 10 0 0 1 0 20" />
                      </svg>
                      Loading&hellip;
                    </div>
                  }
                  scrollableTarget={scrollContainerId}
                  style={{ overflow: "hidden" }}
                >
                  {options.map((option, index) => {
                    const sel = isOptionSelected(option);
                    return (
                      <div
                        key={String(option.value)}
                        id={optionId(index)}
                        className={cx(styles.item, sel && styles.itemSelected, index === activeIndex && styles.itemActive)}
                        onClick={() => handleSelect(option)}
                        role="option"
                        aria-selected={sel}
                      >
                        <div className={cx(styles.itemCheck, sel && styles.itemCheckSelected)} aria-hidden="true">
                          <svg width="9" height="9" fill="none" viewBox="0 0 24 24" stroke="#fff" strokeWidth="3.5">
                            <polyline points="20 6 9 17 4 12" />
                          </svg>
                        </div>
                        <div className={styles.itemBody}>
                          <div className={styles.itemId}>{option.label}</div>
                        </div>
                      </div>
                    );
                  })}
                </InfiniteList>
              )}
            </div>
          </div>

          <div className={styles.dropdownFoot}>
            <span className={styles.footCount}>
              <strong>{selected.length}</strong> selected
            </span>
            <button type="button" className={styles.footClear} onClick={handleClear}>
              Clear
            </button>
          </div>
        </div>
      )}

      {(errorMessage || description) && (
        <div id={helperId} className={cx(styles.helper, errorMessage && styles.helperError)}>
          {errorMessage ?? description}
        </div>
      )}
    </div>
  );
};

export default memo(RelationInput) as typeof RelationInput;
