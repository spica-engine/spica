import React, { useCallback, useMemo, useState } from "react";
import { Button, FlexElement, Icon, type TableColumn } from "@spica/ui-kit";
import {
  useGetApiKeysQuery,
  useDeleteApiKeyMutation,
  type ApiKey as ApiKeyType,
} from "../../store/api/apiKeyApi";
import { useGetPoliciesQuery, type Policy } from "../../store/api/policyApi";
import DeleteEntity from "../../components/prefabs/delete-entity/DeleteEntity";
import { usePagedList } from "../../hooks/usePagedList";
import PagedTable from "../../components/organisms/paged-table/PagedTable";
import { matchesSearch } from "../../utils/accessListQuery";
import { policyDisplayName } from "../../utils/policyDisplayName";
import { maskSecret } from "./maskSecret";
import ApiKeyDrawer from "./ApiKeyDrawer";
import ApiKeyActionBar from "../../components/molecules/api-key-action-bar/ApiKeyActionBar";
import styles from "./ApiKey.module.scss";
import sharedStyles from "../shared/EntityPage.module.scss";
import bucketStyles from "../bucket/Bucket.module.scss";
import { idOf } from "../../utils/recordKey";

const PAGE_SIZE = 20;

const ApiKeyPage = () => {
  const [skip, setSkip] = useState(0);
  const [searchQuery, setSearchQuery] = useState("");

  const isSearching = searchQuery.trim().length > 0;

  const {
    currentData: apiKeyResponse,
    isLoading,
    isFetching,
  } = useGetApiKeysQuery(isSearching ? { skip: 0 } : { limit: PAGE_SIZE, skip }, {
    refetchOnMountOrArgChange: true,
  });

  const {
    items: allItems,
    total,
    hasMore,
    isFetchingMore,
    loadMore,
    reset: resetList,
  } = usePagedList<ApiKeyType>({
    page: apiKeyResponse?.data,
    total: apiKeyResponse?.meta?.total,
    isFetching,
    pageSize: PAGE_SIZE,
    queryKey: isSearching ? "search" : "all",
    skip,
    setSkip,
  });

  const { data: policies } = useGetPoliciesQuery();
  const [deleteApiKeyMutation] = useDeleteApiKeyMutation();
  const deleteApiKey = useCallback(
    (id: string) => deleteApiKeyMutation(id) as ReturnType<typeof deleteApiKeyMutation> & { unwrap: () => Promise<void> },
    [deleteApiKeyMutation]
  );

  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [selectedApiKey, setSelectedApiKey] = useState<ApiKeyType | null>(null);
  const [createdKey, setCreatedKey] = useState<string | null>(null);
  const [copiedKeyId, setCopiedKeyId] = useState<string | null>(null);
  const [revealedKeyIds, setRevealedKeyIds] = useState<Set<string>>(() => new Set());

  const toggleReveal = useCallback((id: string) => {
    setRevealedKeyIds((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const policyNameMap = useMemo(() => {
    const map = new Map<string, string>();
    (policies ?? []).forEach((p: Policy) => map.set(idOf(p)!, policyDisplayName(p.name)));
    return map;
  }, [policies]);

  const handleOpenCreateDrawer = useCallback(() => {
    setSelectedApiKey(null);
    setIsDrawerOpen(true);
  }, []);

  const handleOpenEditDrawer = useCallback((apiKey: ApiKeyType) => {
    setSelectedApiKey(apiKey);
    setIsDrawerOpen(true);
  }, []);

  const handleCloseDrawer = useCallback(() => {
    setIsDrawerOpen(false);
    setSelectedApiKey(null);
    resetList();
  }, [resetList]);

  const handleKeyCreated = useCallback((key: string) => {
    setCreatedKey(key);
  }, []);

  const handleCopyKey = useCallback(
    (key: string, id?: string) => {
      navigator.clipboard.writeText(key);
      if (id) {
        setCopiedKeyId(id);
        setTimeout(() => setCopiedKeyId(null), 1500);
      }
    },
    []
  );

  const filteredItems = useMemo(() => {
    if (!isSearching) return allItems;
    return allItems.filter((item) =>
      matchesSearch(searchQuery, item.name, idOf(item), item.description)
    );
  }, [allItems, isSearching, searchQuery]);

  const columns: TableColumn<ApiKeyType>[] = useMemo(
    () => [
      {
        header: <FlexElement>#</FlexElement>,
        key: "recordId",
        width: "220px",
        minWidth: "220px",
        renderCell: ({ row }) => <span className={sharedStyles.ellipsisCell}>{idOf(row)}</span>,
      },
      {
        header: <FlexElement>Name</FlexElement>,
        key: "name",
        width: "180px",
        minWidth: "140px",
        renderCell: ({ row }) => (
          <span className={sharedStyles.ellipsisCell} title={row.name}>
            {row.name}
          </span>
        ),
      },
      {
        header: <FlexElement>Key</FlexElement>,
        key: "key",
        width: "240px",
        minWidth: "180px",
        renderCell: ({ row }) => {
          const id = idOf(row)!;
          const revealed = revealedKeyIds.has(id);
          return (
            <span className={styles.keyCell}>
              <span className={styles.keyText}>
                {row.key ? (revealed ? row.key : maskSecret(row.key)) : "—"}
              </span>
              {row.key && (
                <>
                  <Button
                    variant="icon"
                    color="default"
                    className={styles.keyCopyButton}
                    title={revealed ? "Hide key" : "Show key"}
                    aria-label={revealed ? `Hide key of ${row.name}` : `Show key of ${row.name}`}
                    aria-pressed={revealed}
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleReveal(id);
                    }}
                  >
                    <Icon name={revealed ? "eyeOff" : "eye"} />
                  </Button>
                  <Button
                    variant="icon"
                    color="default"
                    className={`${styles.keyCopyButton} ${copiedKeyId === id ? styles.keyCopied : ""}`}
                    title={copiedKeyId === id ? "Copied" : "Copy key"}
                    aria-label={`Copy key of ${row.name}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleCopyKey(row.key!, id);
                    }}
                  >
                    <Icon name={copiedKeyId === id ? "check" : "contentCopy"} />
                  </Button>
                </>
              )}
            </span>
          );
        },
      },
      {
        header: <FlexElement>Description</FlexElement>,
        key: "description",
        width: "220px",
        minWidth: "160px",
        renderCell: ({ row }) => (
          <span className={sharedStyles.ellipsisCell} title={row.description}>
            {row.description || "—"}
          </span>
        ),
      },
      {
        header: <FlexElement>Policies</FlexElement>,
        key: "policies",
        width: "250px",
        minWidth: "180px",
        renderCell: ({ row }) => {
          const policyNames = (row.policies ?? [])
            .map((id) => policyNameMap.get(id) || id)
            .join(", ");
          return (
            <span className={sharedStyles.policiesCell} title={policyNames}>
              {policyNames || "—"}
            </span>
          );
        },
      },
      {
        header: <FlexElement>Expires</FlexElement>,
        key: "expires_at",
        width: "180px",
        minWidth: "160px",
        renderCell: ({ row }) => {
          if (!row.expires_at) {
            return (
              <span
                className={styles.noExpiration}
                title="Not recommended. Keys without an expiration are supported only for backward compatibility and will be removed in a future version."
              >
                No expiration
              </span>
            );
          }
          const expired = new Date(row.expires_at).getTime() <= Date.now();
          return (
            <span className={expired ? styles.statusInactive : undefined}>
              {new Date(row.expires_at).toLocaleDateString()}
              {expired ? " (expired)" : ""}
            </span>
          );
        },
      },
      {
        header: <FlexElement>Last used</FlexElement>,
        key: "last_used_at",
        width: "180px",
        minWidth: "160px",
        renderCell: ({ row }) => (
          <span>
            {row.last_used_at ? new Date(row.last_used_at).toLocaleString() : "Never"}
          </span>
        ),
      },
      {
        header: <FlexElement>Status</FlexElement>,
        key: "active",
        width: "120px",
        minWidth: "100px",
        renderCell: ({ row }) => (
          <span
            className={
              row.active !== false ? styles.statusActive : styles.statusInactive
            }
          >
            <span className={styles.statusDot} />
            {row.active !== false ? "Active" : "Inactive"}
          </span>
        ),
      },
      {
        header: (
          <FlexElement
            dimensionX="fill"
            alignment="rightCenter"
            direction="horizontal"
          >
            Actions
          </FlexElement>
        ),
        key: "actions",
        width: "100px",
        minWidth: "100px",
        renderCell: ({ row }) => (
          <FlexElement
            dimensionX="fill"
            alignment="rightCenter"
            direction="horizontal"
          >
            <Button
              variant="icon"
              color="default"
              className={sharedStyles.actionButton}
              title="Edit API key"
              aria-label={`Edit ${row.name}`}
              onClick={(e) => {
                e.stopPropagation();
                handleOpenEditDrawer(row);
              }}
            >
              <Icon name="pencil" />
            </Button>
            <DeleteEntity
              entityId={idOf(row)!}
              entityName={row.name}
              entityLabel="API key"
              deleteMutation={deleteApiKey}
              onDeleted={resetList}
            >
              {({ onOpen }) => (
                <Button
                  variant="icon"
                  color="danger"
                  className={sharedStyles.actionButton}
                  title="Delete API key"
                  aria-label={`Delete ${row.name}`}
                  onClick={onOpen}
                >
                  <Icon name="delete" />
                </Button>
              )}
            </DeleteEntity>
          </FlexElement>
        ),
      },
    ],
    [
      handleOpenEditDrawer,
      policyNameMap,
      resetList,
      deleteApiKey,
      handleCopyKey,
      copiedKeyId,
      revealedKeyIds,
      toggleReveal,
    ]
  );

  return (
    <div className={bucketStyles.container}>
      <ApiKeyActionBar
        onSearch={setSearchQuery}
        onNewApiKey={handleOpenCreateDrawer}
      />

      <PagedTable<ApiKeyType>
        columns={columns}
        data={filteredItems}
        loading={isLoading}
        skeletonRowCount={10}
        totalCount={isSearching ? filteredItems.length : total}
        hasMore={!isSearching && hasMore}
        isFetchingMore={isFetchingMore}
        onLoadMore={loadMore}
        itemNoun="API keys"
        stickyLastColumn
        onRowClick={({ row }) => handleOpenEditDrawer(row)}
        emptyState={
          isSearching
            ? {
                title: "No API keys match",
                description: `No API key name, ID or description contains “${searchQuery.trim()}”.`,
              }
            : {
                title: "No API keys found",
                description: "There are no API keys yet. Create one to get started.",
                actions: (
                  <Button onClick={handleOpenCreateDrawer}>
                    <Icon name="plus" size={14} />
                    New API Key
                  </Button>
                ),
              }
        }
      />

      <ApiKeyDrawer
        isOpen={isDrawerOpen}
        selectedApiKey={selectedApiKey}
        onClose={handleCloseDrawer}
        onKeyCreated={handleKeyCreated}
      />
    </div>
  );
};

export default ApiKeyPage;

