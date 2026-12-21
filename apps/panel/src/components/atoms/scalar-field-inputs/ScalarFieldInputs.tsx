import {useEffect, useId, useMemo, useRef, useState, type ChangeEvent} from "react";
import {ChipInput, DatePicker, Select, Switch, type TypeValue} from "@spica/ui-kit";
import type {TypeChangeEvent} from "@spica/ui-kit/dist/custom-hooks/useInputRepresenter";
import FieldShell from "../field-shell/FieldShell";
import {useReportFieldIssue} from "../../../contexts/FieldIssuesContext";
import styles from "./ScalarFieldInputs.module.scss";

export interface ScalarFieldInputProps<T> {
  fieldKey: string;
  title?: string;
  description?: string;
  value?: T;
  enum?: (string | number)[];
  placeholder?: string;
  className?: string;
  onChange?: (event: TypeChangeEvent<T>) => void;
}

const DATE_FORMAT = "YYYY-MM-DD HH:mm:ss";
const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

const hasOptions = (options?: unknown[]): options is (string | number)[] =>
  Array.isArray(options) && options.length > 0;

export const SelectFieldInput = ({
  fieldKey,
  title,
  description,
  value,
  enum: options,
  multiple = false,
  maxCount,
  onChange
}: ScalarFieldInputProps<any> & {multiple?: boolean; maxCount?: number}) => {
  const selected = multiple
    ? Array.isArray(value)
      ? value
      : []
    : value === null || value === undefined || value === ""
      ? undefined
      : value;

  return (
    <FieldShell label={title} description={description}>
      <div className={`${styles.selectWrapper} ${multiple ? styles.multiSelect : ""}`}>
        <Select
          options={options ?? []}
          value={selected as TypeValue}
          multiple={multiple}
          maxCount={maxCount}
          clearable
          placeholder={multiple ? "Select values" : "Select a value"}
          dimensionX="fill"
          onChange={next => {
            const normalized = multiple
              ? Array.isArray(next)
                ? next
                : next === undefined || next === null || next === ""
                  ? []
                  : [next]
              : Array.isArray(next)
                ? next[0]
                : next;
            onChange?.({key: fieldKey, value: normalized === "" ? undefined : normalized});
          }}
        />
      </div>
    </FieldShell>
  );
};

export const StringFieldInput = (props: ScalarFieldInputProps<string>) => {
  const id = useId();
  const {fieldKey, title, description, value, placeholder, onChange} = props;
  if (hasOptions(props.enum)) return <SelectFieldInput {...props} />;
  return (
    <FieldShell label={title} description={description} htmlFor={id}>
      <input
        id={id}
        className={styles.input}
        type="text"
        value={typeof value === "string" ? value : ""}
        placeholder={placeholder}
        onChange={event => onChange?.({key: fieldKey, value: event.target.value})}
      />
    </FieldShell>
  );
};

export const TextareaFieldInput = ({
  fieldKey,
  title,
  description,
  value,
  placeholder,
  onChange
}: ScalarFieldInputProps<string>) => {
  const id = useId();
  return (
    <FieldShell label={title} description={description} htmlFor={id}>
      <textarea
        id={id}
        className={`${styles.input} ${styles.textarea}`}
        rows={4}
        value={typeof value === "string" ? value : ""}
        placeholder={placeholder}
        onChange={event => onChange?.({key: fieldKey, value: event.target.value})}
      />
    </FieldShell>
  );
};

const numberToText = (value: unknown) =>
  typeof value === "number" && Number.isFinite(value) ? String(value) : "";

export const NumberFieldInput = (props: ScalarFieldInputProps<number | undefined>) => {
  const id = useId();
  const {fieldKey, title, description, value, placeholder, onChange} = props;
  const [draft, setDraft] = useState(() => numberToText(value));
  const lastEmitted = useRef<unknown>(value);

  useEffect(() => {
    if (value === lastEmitted.current) return;
    lastEmitted.current = value;
    setDraft(numberToText(value));
  }, [value]);

  const trimmed = draft.trim();
  const parsed = trimmed === "" ? undefined : Number(trimmed.replace(",", "."));
  const issue = parsed !== undefined && !Number.isFinite(parsed) ? "Enter a valid number" : null;
  useReportFieldIssue(fieldKey, issue);

  if (hasOptions(props.enum)) return <SelectFieldInput {...props} />;

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    const text = event.target.value;
    setDraft(text);
    const next = text.trim() === "" ? undefined : Number(text.trim().replace(",", "."));
    if (next !== undefined && !Number.isFinite(next)) return;
    lastEmitted.current = next;
    onChange?.({key: fieldKey, value: next});
  };

  return (
    <FieldShell label={title} description={description} htmlFor={id}>
      <input
        id={id}
        className={`${styles.input} ${issue ? styles.invalid : ""}`}
        type="text"
        inputMode="decimal"
        value={draft}
        placeholder={placeholder ?? "0"}
        onChange={handleChange}
        aria-invalid={Boolean(issue)}
      />
      {issue && <div className={styles.issue}>{issue}</div>}
    </FieldShell>
  );
};

export const BooleanFieldInput = ({
  fieldKey,
  title,
  description,
  value,
  inline = false,
  onChange
}: ScalarFieldInputProps<boolean> & {inline?: boolean}) => {
  const control = (
    <Switch
      checked={value === true}
      size="small"
      aria-label={(typeof title === "string" && title.trim()) || "List item"}
      onChange={checked => onChange?.({key: fieldKey, value: checked})}
    />
  );
  if (inline) {
    return (
      <div className={styles.inlineSwitch}>
        <div className={styles.inlineText}>
          <span className={styles.inlineLabel}>{title}</span>
          {description && <span className={styles.inlineDescription}>{description}</span>}
        </div>
        {control}
      </div>
    );
  }
  return (
    <FieldShell label={title} description={description}>
      <div className={styles.switchRow}>{control}</div>
    </FieldShell>
  );
};

export const ChipFieldInput = ({
  fieldKey,
  title,
  description,
  value,
  valueType,
  placeholder,
  onChange
}: ScalarFieldInputProps<(string | number)[]> & {valueType?: "string" | "number"}) => (
  <FieldShell label={title} description={description}>
    <ChipInput
      value={(Array.isArray(value) ? value : []) as string[]}
      valueType={valueType}
      placeholder={placeholder ?? "Type a value, then press Enter"}
      onChange={next => onChange?.({key: fieldKey, value: next as (string | number)[]})}
    />
  </FieldShell>
);

const toDateOrNull = (value: unknown): Date | null => {
  if (value === null || value === undefined || value === "") return null;
  const date = value instanceof Date ? value : new Date(value as string);
  return isNaN(date.getTime()) ? null : date;
};

export const DateFieldInput = ({
  fieldKey,
  title,
  description,
  value,
  onChange
}: ScalarFieldInputProps<Date | string | null>) => {
  const date = toDateOrNull(value);
  const timezone = useMemo(() => Intl.DateTimeFormat().resolvedOptions().timeZone, []);
  return (
    <FieldShell label={title} description={description ?? `Local time (${timezone})`}>
      <div className={styles.dateWrapper}>
        <DatePicker
          value={date}
          showTime
          allowClear
          format={DATE_FORMAT}
          placeholder="No date"
          onChange={next => {
            const text = Array.isArray(next) ? next[0] : next;
            const parsed = text ? new Date(text) : null;
            onChange?.({
              key: fieldKey,
              value: parsed && !isNaN(parsed.getTime()) ? parsed : null
            });
          }}
        />
      </div>
    </FieldShell>
  );
};

export const ColorFieldInput = ({
  fieldKey,
  title,
  description,
  value,
  onChange
}: ScalarFieldInputProps<string | null>) => {
  const id = useId();
  const pickerRef = useRef<HTMLInputElement>(null);
  const color = typeof value === "string" && HEX_COLOR.test(value) ? value.toLowerCase() : null;
  const [draft, setDraft] = useState(color ?? "");

  useEffect(() => {
    setDraft(color ?? "");
  }, [color]);

  const emit = (next: string | null) => onChange?.({key: fieldKey, value: next});
  const issue = draft && !HEX_COLOR.test(draft) ? "Use a hex color such as #1a2b3c" : null;
  useReportFieldIssue(fieldKey, issue);

  return (
    <FieldShell label={title} description={description} htmlFor={id}>
      <div className={styles.colorRow}>
        <button
          type="button"
          className={`${styles.swatch} ${color ? "" : styles.swatchEmpty}`}
          style={color ? {background: color} : undefined}
          onClick={() => pickerRef.current?.click()}
          aria-label={color ? `Change color ${color}` : "Pick a color"}
        />
        <input
          ref={pickerRef}
          className={styles.hiddenPicker}
          type="color"
          tabIndex={-1}
          aria-hidden="true"
          value={color ?? "#000000"}
          onChange={event => emit(event.target.value)}
        />
        <input
          id={id}
          className={`${styles.input} ${styles.hexInput} ${issue ? styles.invalid : ""}`}
          type="text"
          value={draft}
          placeholder="No color"
          maxLength={7}
          onChange={event => {
            const text = event.target.value.trim();
            setDraft(text);
            if (text === "") emit(null);
            else if (HEX_COLOR.test(text)) emit(text.toLowerCase());
          }}
        />
        {color && (
          <button type="button" className={styles.linkButton} onClick={() => emit(null)}>
            Clear
          </button>
        )}
      </div>
      {issue && <div className={styles.issue}>{issue}</div>}
    </FieldShell>
  );
};
