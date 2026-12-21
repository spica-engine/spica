import type {ConfigSchemaProperty} from "../../../store/api/configApi";
import {getNestedValue, humanize} from "../../../pages/config/configHelpers";
import {getEffectiveDefault, parseNumericInput} from "../../../pages/config/configValidation";
import {useConfigFieldError} from "../../organisms/schema-form-renderer/ConfigFieldErrorsContext";
import styles from "../schema-field-shared.module.scss";

type SchemaIntegerFieldProps = {
  path: string;
  schema: ConfigSchemaProperty;
  options: Record<string, unknown>;
  onUpdate: (path: string, value: unknown) => void;
  isNested?: boolean;
};

const SchemaIntegerField = ({path, schema, options, onUpdate, isNested = false}: SchemaIntegerFieldProps) => {
  const currentValue = getNestedValue(options, path);
  const numValue = currentValue === undefined || currentValue === null ? "" : String(currentValue);
  const fieldKey = path.split(".").pop()!;
  const description = schema.description;
  const error = useConfigFieldError(path);
  const inputId = `config-field-${path}`;
  const errorId = `${inputId}-error`;
  const defaultHint = getEffectiveDefault(path);

  const row = (
    <div className={styles.fieldRow}>
      <div className={styles.fieldInfo}>
        <label className={styles.fieldLabel} htmlFor={inputId} title={path}>
          {humanize(fieldKey)}
        </label>
        {description && <span className={styles.fieldDescription}>{description}</span>}
      </div>
      <div className={styles.numFieldInput}>
        <div className={`${styles.settingNumInput} ${error ? styles.settingNumInputError : ""}`}>
          <div className={styles.numIcon}>
            <svg width="12" height="12" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <line x1="4" y1="9" x2="20" y2="9" />
              <line x1="4" y1="15" x2="20" y2="15" />
              <line x1="10" y1="3" x2="8" y2="21" />
              <line x1="16" y1="3" x2="14" y2="21" />
            </svg>
          </div>
          <input
            id={inputId}
            type="number"
            inputMode="numeric"
            className={styles.numInput}
            value={numValue}
            placeholder={defaultHint}
            title={`Leave empty to use the default (${defaultHint})`}
            aria-invalid={!!error}
            aria-describedby={error ? errorId : undefined}
            onChange={e => onUpdate(path, parseNumericInput(e.target.value))}
          />
        </div>
        {error && (
          <span id={errorId} className={styles.fieldError} role="alert">
            {error}
          </span>
        )}
      </div>
    </div>
  );

  if (isNested) return row;

  return <div className={styles.standaloneCard}>{row}</div>;
};

export default SchemaIntegerField;
