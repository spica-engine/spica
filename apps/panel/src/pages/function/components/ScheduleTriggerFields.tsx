import {useMemo} from "react";
import {listTimeZones, nextCronRuns, validateCron} from "../utils/cron";
import styles from "./TriggerPanel.module.scss";

type ScheduleTriggerFieldsProps = {
  index: number;
  frequency: string;
  timezone: string;
  allowedTimeZones?: string[];
  onChange: (key: "frequency" | "timezone", value: string) => void;
};

const CRON_PRESETS = [
  {label: "Every minute", value: "* * * * *"},
  {label: "Every 5 minutes", value: "*/5 * * * *"},
  {label: "Hourly", value: "0 * * * *"},
  {label: "Daily at 09:00", value: "0 9 * * *"},
  {label: "Mondays at 09:00", value: "0 9 * * 1"}
];

const ScheduleTriggerFields = ({index, frequency, timezone, allowedTimeZones, onChange}: ScheduleTriggerFieldsProps) => {
  const zones = useMemo(
    () => (allowedTimeZones && allowedTimeZones.length ? allowedTimeZones : listTimeZones()),
    [allowedTimeZones]
  );
  const validation = useMemo(() => validateCron(frequency), [frequency]);
  const timezoneValid = !timezone || zones.includes(timezone);
  const nextRuns = useMemo(
    () => (validation.valid && timezoneValid ? nextCronRuns(frequency, {timeZone: timezone || undefined, count: 3}) : []),
    [validation.valid, timezoneValid, frequency, timezone]
  );
  const runFormatter = useMemo(() => {
    try {
      return new Intl.DateTimeFormat(undefined, {
        dateStyle: "medium",
        timeStyle: "medium",
        hourCycle: "h23",
        timeZone: timezone || undefined
      });
    } catch {
      return new Intl.DateTimeFormat(undefined, {dateStyle: "medium", timeStyle: "medium", hourCycle: "h23"});
    }
  }, [timezone]);

  const cronId = `schedule-cron-${index}`;
  const tzId = `schedule-tz-${index}`;
  const tzListId = `schedule-tz-list-${index}`;

  return (
    <>
      <div className={styles.fieldGroup}>
        <label className={styles.fieldLabel} htmlFor={cronId}>
          Cron Expression
        </label>
        <input
          id={cronId}
          className={`${styles.numberInput} ${!validation.valid ? styles.inputInvalid : ""}`}
          placeholder="* * * * *"
          value={frequency}
          aria-invalid={!validation.valid}
          aria-describedby={`${cronId}-hint`}
          onChange={e => onChange("frequency", e.target.value)}
        />
        <div className={styles.chipRow}>
          {CRON_PRESETS.map(preset => (
            <button
              type="button"
              key={preset.value}
              className={`${styles.optionChip} ${frequency === preset.value ? styles.optionChipOn : ""}`}
              aria-pressed={frequency === preset.value}
              onClick={() => onChange("frequency", preset.value)}
            >
              {preset.label}
            </button>
          ))}
        </div>
        <span id={`${cronId}-hint`} className={validation.valid ? styles.fieldHint : styles.fieldWarning}>
          {validation.valid
            ? `minute hour day month weekday${validation.hasSeconds ? " (with leading seconds)" : ""}; each field is *, a number or */step`
            : validation.error}
        </span>
        {nextRuns.length > 0 && (
          <div className={styles.nextRuns}>
            <span className={styles.fieldLabel}>Next runs</span>
            <ul>
              {nextRuns.map(run => (
                <li key={run.getTime()}>{runFormatter.format(run)}</li>
              ))}
            </ul>
          </div>
        )}
      </div>
      <div className={styles.fieldGroup}>
        <label className={styles.fieldLabel} htmlFor={tzId}>
          Timezone
        </label>
        <input
          id={tzId}
          className={`${styles.numberInput} ${!timezoneValid ? styles.inputInvalid : ""}`}
          list={tzListId}
          placeholder="Search a timezone, e.g. Europe/Istanbul"
          value={timezone}
          aria-invalid={!timezoneValid}
          onChange={e => onChange("timezone", e.target.value)}
        />
        <datalist id={tzListId}>
          {zones.map(zone => (
            <option key={zone} value={zone} />
          ))}
        </datalist>
        {!timezone && <span className={styles.fieldWarning}>Timezone is required.</span>}
        {!timezoneValid && <span className={styles.fieldWarning}>Unknown timezone. Pick one from the list.</span>}
      </div>
    </>
  );
};

export default ScheduleTriggerFields;
