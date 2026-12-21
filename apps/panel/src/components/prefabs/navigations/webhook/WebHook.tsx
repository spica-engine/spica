/**
 * @owner Kanan Gasimov
 * email: rio.kenan@gmail.com
 */

import React, { memo, useState, useCallback, useMemo } from "react";
import { Link, useLocation } from "react-router-dom";
import styles from "../Navigation.module.scss";
import webhookStyles from "./WebHook.module.scss";
import { Drawer, FlexElement, Icon, Popover } from "@spica/ui-kit";
import { useGetWebhooksQuery, useUpdateWebhookMutation, type Webhook } from "../../../../store/api/webhookApi";
import AddWebhookForm from "./AddWebhookForm";
import { InfoRow } from "./InfoRow";
import { idOf } from "../../../../utils/recordKey";
import { naturalCompare } from "../../../../utils/naturalCompare";
import { useCollectionLabels } from "./useCollectionLabels";

const PAGE_SIZE = 50;

interface WebhookItemProps {
  webhook: Webhook;
  isActive: boolean;
}

const WebhookItem = memo(({ webhook, isActive }: WebhookItemProps) => {
  const [updateWebhook, { isLoading: isUpdating }] = useUpdateWebhookMutation();
  const { labelFor } = useCollectionLabels();
  const isRunning = webhook.trigger?.active ?? false;

  const handleToggleRunning = useCallback(
    async (e: React.MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (!idOf(webhook) || isUpdating) return;
      await updateWebhook({
        id: idOf(webhook)!,
        body: {
          title: webhook.title,
          url: webhook.url,
          body: webhook.body,
          trigger: { ...webhook.trigger, active: !isRunning },
        },
      });
    },
    [webhook, isRunning, isUpdating, updateWebhook]
  );

  return (
    <Link
      to={idOf(webhook) ? `/webhook/${idOf(webhook)!}` : "#"}
      className={`${webhookStyles.webhookItem} ${isActive ? webhookStyles.webhookItemActive : ""}`}
    >
      <Icon name="webhook" size="sm" className={webhookStyles.webhookIcon} />
      <span className={webhookStyles.webhookName}>
        {webhook.title || webhook.url}
      </span>
      <div
        className={`${webhookStyles.statusDot} ${
          isRunning ? webhookStyles.statusDotActive : webhookStyles.statusDotInactive
        }`}
        title={isRunning ? "Running" : "Stopped"}
        aria-label={isRunning ? "Running" : "Stopped"}
        role="img"
      />
      <Popover
          trigger="hover"
          content={
            <FlexElement direction="vertical" gap={8} alignment="leftTop">
              <InfoRow
                label="ID"
                value={idOf(webhook)!}
                labelWidth={80}
                valueClassName={webhookStyles.popoverValue}
                labelClassName={webhookStyles.popoverLabel}
              />
              <InfoRow
                label="Trigger"
                value={`${labelFor(webhook.trigger?.options?.collection)} · ${webhook.trigger?.options?.type ?? "-"}`}
                labelWidth={80}
                valueClassName={webhookStyles.popoverValue}
                labelClassName={webhookStyles.popoverLabel}
              />
              <div className={webhookStyles.popoverRow}>
                <span className={webhookStyles.popoverLabel} style={{ minWidth: 80 }}>Running</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={isRunning}
                  aria-label={isRunning ? "Stop webhook" : "Start webhook"}
                  className={`${webhookStyles.toggleSwitch} ${isRunning ? webhookStyles.toggleSwitchOn : ""}`}
                  onClick={handleToggleRunning}
                  disabled={isUpdating}
                />
                <span className={webhookStyles.popoverValue}>{isRunning ? "Running" : "Stopped"}</span>
              </div>
            </FlexElement>
          }
        >
        <div className={webhookStyles.dotsMenu}>
            <Icon name="dotsVertical" size="sm" />
          </div>
        </Popover>
    </Link>
  );
});

const WebHook = () => {
  const [pages, setPages] = useState(1);
  const [searchQuery, setSearchQuery] = useState("");
  const [knownTotal, setKnownTotal] = useState(0);
  const limit = searchQuery.trim() ? Math.max(PAGE_SIZE * pages, knownTotal) : PAGE_SIZE * pages;
  const { data, isLoading, isFetching } = useGetWebhooksQuery({ limit });
  const total = data?.meta?.total ?? data?.data?.length ?? 0;
  if (total !== knownTotal && data) setKnownTotal(total);
  const webhooks = useMemo(() => {
    const query = searchQuery.trim().toLocaleLowerCase();
    return [...(data?.data ?? [])]
      .filter(
        (webhook) =>
          !query ||
          (webhook.title ?? "").toLocaleLowerCase().includes(query) ||
          (webhook.url ?? "").toLocaleLowerCase().includes(query)
      )
      .sort((a, b) => naturalCompare(a.title || a.url, b.title || b.url));
  }, [data, searchQuery]);
  const loadedCount = data?.data?.length ?? 0;
  const location = useLocation();
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);

  const activeWebhookId = useMemo(() => {
    const match = location.pathname.match(/^\/webhook\/(.+)/);
    return match ? match[1] : null;
  }, [location.pathname]);

  const handleOpenDrawer = useCallback(() => setIsDrawerOpen(true), []);
  const handleCloseDrawer = useCallback(() => setIsDrawerOpen(false), []);

  return (
    <div className={styles.container}>
      <div className={styles.sidebarHead}>
        <div className={styles.sidebarTopRow}>
          <span className={styles.sidebarLabel}>Webhooks</span>
        </div>
        <div className={styles.searchBox}>
          <Icon name="search" size="sm" />
          <input
            placeholder="Search webhooks…"
            aria-label="Search webhooks"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>
      </div>

      <div className={webhookStyles.webhooksItemContainer}>
        {isLoading && (
          <span className={webhookStyles.stateText}>Loading…</span>
        )}
        {!isLoading && webhooks.length === 0 && (
          <span className={webhookStyles.stateText}>
            {searchQuery.trim() ? "No webhooks match your search" : "No webhooks"}
          </span>
        )}
        {!isLoading &&
          webhooks.map((webhook) => (
            <WebhookItem
              key={idOf(webhook) ?? webhook.url}
              webhook={webhook}
              isActive={activeWebhookId === idOf(webhook)}
            />
          ))}
        {!isLoading && !searchQuery.trim() && loadedCount < total && (
          <button
            type="button"
            className={webhookStyles.loadMoreBtn}
            onClick={() => setPages((current) => current + 1)}
            disabled={isFetching}
          >
            {isFetching ? "Loading…" : `Show more (${loadedCount} of ${total})`}
          </button>
        )}
      </div>

      <div className={webhookStyles.addWebhookBtnWrapper}>
        <button className={webhookStyles.addWebhookBtn} onClick={handleOpenDrawer} type="button">
          <Icon name="plus" size="sm" />
          New Webhook
        </button>
      </div>

      <Drawer
        placement="right"
        size={600}
        isOpen={isDrawerOpen}
        onClose={handleCloseDrawer}
        showCloseButton={false}
        scrollableContentClassName={webhookStyles.drawerScrollable}
      >
        <div className={webhookStyles.drawerContent}>
          <div className={webhookStyles.drawerHeader}>
            <div className={webhookStyles.drawerHeaderInfo}>
              <div className={webhookStyles.drawerTitle}>Add Webhook</div>
              <div className={webhookStyles.drawerSubtitle}>create new webhook</div>
            </div>
            <button className={webhookStyles.drawerClose} onClick={handleCloseDrawer} type="button" aria-label="Close" title="Close">
              <svg width="13" height="13" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.2}>
                <line x1="18" y1="6" x2="6" y2="18" />
                <line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>
          </div>
          <div className={webhookStyles.drawerBody}>
            <AddWebhookForm
              key={isDrawerOpen ? "create" : "closed"}
              onClose={handleCloseDrawer}
            />
          </div>
        </div>
      </Drawer>
    </div>
  );
};

export default memo(WebHook);
