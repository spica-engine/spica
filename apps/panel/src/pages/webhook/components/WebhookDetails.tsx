import React, { useCallback, useState } from "react";
import { useUpdateWebhookMutation, type Webhook, type WebhookLog } from "../../../store/api/webhookApi";
import styles from "../Webhook.module.scss";
import { idOf } from "../../../utils/recordKey";
import { apiErrorMessage, useCollectionLabels } from "../../../components/prefabs/navigations/webhook/useCollectionLabels";
import { timestampFromId } from "../../../utils/idTimestamp";

type WebhookDetailsProps = {
  webhook: Webhook;
  logs?: WebhookLog[];
};

const EVENT_LABELS: Record<string, string> = {
  INSERT: "on insert",
  UPDATE: "on update",
  REPLACE: "on replace",
  DELETE: "on delete",
};

const dateFormatter = new Intl.DateTimeFormat(undefined, {
  dateStyle: "medium",
  timeStyle: "short",
  hourCycle: "h23",
});

export const WebhookDetails: React.FC<WebhookDetailsProps> = ({ webhook, logs = [] }) => {
  const isActive = webhook.trigger?.active ?? false;
  const [updateWebhook, { isLoading: isUpdating }] = useUpdateWebhookMutation();
  const [toggleError, setToggleError] = useState<string | null>(null);
  const { labelFor } = useCollectionLabels();

  const handleToggleActive = useCallback(async () => {
    if (!idOf(webhook) || isUpdating) return;
    setToggleError(null);
    try {
      await updateWebhook({
        id: idOf(webhook)!,
        body: {
          title: webhook.title,
          url: webhook.url,
          body: webhook.body,
          trigger: {
            ...webhook.trigger,
            active: !isActive,
          },
        },
      }).unwrap();
    } catch (error) {
      setToggleError(apiErrorMessage(error, "Could not change the status."));
    }
  }, [webhook, isActive, isUpdating, updateWebhook]);

  const collection = webhook.trigger?.options?.collection;
  const event = webhook.trigger?.options?.type;
  const logTime = (log: WebhookLog) => new Date(log.created_at ?? timestampFromId(idOf(log)) ?? 0).getTime();
  const lastLog = logs.reduce<WebhookLog | undefined>(
    (latest, log) => (!latest || logTime(log) > logTime(latest) ? log : latest),
    undefined
  );
  const lastLogDate = lastLog ? logTime(lastLog) || null : null;

  return (
    <div className={styles.detailCard}>
      <div className={styles.detailHeader}>
        <span className={styles.detailTitle}>{webhook.title || webhook.url}</span>
        <span
          className={`${styles.detailStatus} ${
            isActive ? styles.statusActive : styles.statusInactive
          }`}
        >
          <svg width="7" height="7" viewBox="0 0 8 8" aria-hidden="true">
            <circle cx="4" cy="4" r="4" fill="currentColor" />
          </svg>
          {isActive ? "Running" : "Stopped"}
        </span>
      </div>

      <div className={styles.detailGrid}>
        <div className={`${styles.detailCell} ${styles.detailCellWide}`}>
          <span className={styles.dcLabel}>URL</span>
          <a
            className={`${styles.dcValue} ${styles.dcMono}`}
            href={webhook.url}
            target="_blank"
            rel="noreferrer noopener"
          >
            {webhook.url || "-"}
          </a>
        </div>
        <div className={styles.detailCell}>
          <span className={styles.dcLabel}>Trigger</span>
          <span className={styles.dcValue} title={collection}>
            {labelFor(collection)} {event ? EVENT_LABELS[event] ?? event.toLowerCase() : ""}
          </span>
        </div>
        <div className={`${styles.detailCell} ${styles.detailCellRight}`}>
          <span className={styles.dcLabel}>Status</span>
          <span className={styles.runningCell}>
            <button
              className={`${styles.toggleSwitch} ${isActive ? styles.toggleSwitchOn : ""}`}
              onClick={handleToggleActive}
              type="button"
              role="switch"
              aria-checked={isActive}
              aria-label={isActive ? "Stop webhook" : "Start webhook"}
              disabled={isUpdating}
            />
            <span className={styles.toggleLabel}>{isActive ? "Running" : "Stopped"}</span>
          </span>
        </div>
        <div className={styles.detailCell}>
          <span className={styles.dcLabel}>Id</span>
          <span className={`${styles.dcValue} ${styles.dcMono}`}>{idOf(webhook) ?? "-"}</span>
        </div>
        <div className={`${styles.detailCell} ${styles.detailCellRight}`}>
          <span className={styles.dcLabel}>Last delivery</span>
          <span className={styles.dcValue}>
            {lastLog
              ? `${lastLog.succeed ? "Succeeded" : "Failed"}${
                  lastLogDate ? `, ${dateFormatter.format(new Date(lastLogDate))}` : ""
                }`
              : "No deliveries yet"}
          </span>
        </div>
      </div>
      {toggleError && (
        <div className={styles.inlineError} role="alert">
          {toggleError}
        </div>
      )}

      <div className={`${styles.detailCell} ${styles.descRow}`}>
        <span className={styles.dcLabel}>Body</span>
        <pre className={`${styles.descText} ${styles.bodyTemplate}`}>{webhook.body || "-"}</pre>
      </div>
    </div>
  );
};

export default WebhookDetails;
