import React, { useCallback, useMemo, useState } from "react";
import { Button, FlexElement, Icon, Spinner, Table, type TableColumn } from "oziko-ui-kit";
import InfiniteScroll from "react-infinite-scroll-component";
import {
  useGetApiKeysQuery,
  useDeleteApiKeyMutation,
  type ApiKey as ApiKeyType,
} from "../../store/api/apiKeyApi";
import { useGetPoliciesQuery, type Policy } from "../../store/api/policyApi";
import DeleteEntity from "../../components/prefabs/delete-entity/DeleteEntity";
import { useInfiniteList } from "../../hooks/useInfiniteList";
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

  const {
    currentData: apiKeyResponse,
    isLoading,
    isFetching,
  } = useGetApiKeysQuery({
    limit: PAGE_SIZE,
    skip,
  });

  const { allItems, hasMore, handleLoadMore, resetList } =
    useInfiniteList<ApiKeyType>({
      response: apiKeyResponse,
      isFetching,
      pageSize: PAGE_SIZE,
      queryKey: "all",
      scrollContainerId: "apikey-scroll-container",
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

  const policyNameMap = useMemo(() => {
    const map = new Map<string, string>();
    (policies ?? []).forEach((p: Policy) => map.set(idOf(p)!, p.name));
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
  }, []);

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
    if (!searchQuery.trim()) return allItems;
    const q = searchQuery.toLowerCase();
    return allItems.filter(
      (item) =>
        item.name?.toLowerCase().includes(q) ||
        idOf(item)?.toLowerCase().includes(q) ||
        item.description?.toLowerCase().includes(q)
    );
  }, [allItems, searchQuery]);

  const columns: TableColumn<ApiKeyType>[] = useMemo(
    () => [
      {
        header: <FlexElement>#</FlexElement>,
        key: "recordId",
        width: "220px",
        minWidth: "220px",
        renderCell: ({ row }) => <span>{idOf(row)}</span>,
      },
      {
        header: <FlexElement>Key</FlexElement>,
        key: "key",
        width: "220px",
        minWidth: "160px",
        renderCell: ({ row }) => (
          <span className={styles.keyCell}>
            <span className={styles.keyText} title={row.key}>
              {row.key || "—"}
            </span>
            {row.key && (
              <Button
                variant="icon"
                color="default"
                className={`${styles.keyCopyButton} ${copiedKeyId === idOf(row) ? styles.keyCopied : ""}`}
                onClick={(e) => {
                  e.stopPropagation();
                  handleCopyKey(row.key!, idOf(row)!);
                }}
              >
                <Icon name={copiedKeyId === idOf(row) ? "check" : "contentCopy"} />
              </Button>
            )}
          </span>
        ),
      },
      {
        header: <FlexElement>Name</FlexElement>,
        key: "name",
        width: "180px",
        minWidth: "140px",
        renderCell: ({ row }) => <span>{row.name}</span>,
      },
      {
        header: <FlexElement>Description</FlexElement>,
        key: "description",
        width: "250px",
        minWidth: "180px",
        renderCell: ({ row }) => (
          <span title={row.description}>{row.description || "—"}</span>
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
              onClick={() => handleOpenEditDrawer(row)}
            >
              <Icon name="pencil" />
            </Button>
            <DeleteEntity
              entityId={idOf(row)!}
              entityName={row.name}
              entityLabel="API KEY"
              deleteMutation={deleteApiKey}
              onDeleted={resetList}
            >
              {({ onOpen }) => (
                <Button
                  variant="icon"
                  color="danger"
                  className={sharedStyles.actionButton}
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
    ]
  );

  return (
    <div className={bucketStyles.container}>
      <ApiKeyActionBar
        onSearch={setSearchQuery}
        onNewApiKey={handleOpenCreateDrawer}
      />

      <div id="apikey-scroll-container" className={sharedStyles.scrollContainer}>
        <InfiniteScroll
          dataLength={filteredItems.length}
          next={handleLoadMore}
          hasMore={hasMore}
          loader={
            <FlexElement dimensionX="fill" alignment="center">
              <Spinner size="small" />
            </FlexElement>
          }
          scrollableTarget="apikey-scroll-container"
        >
          <Table
            columns={columns}
            data={filteredItems}
            loading={isLoading}
            skeletonRowCount={10}
            onRowClick={({ row }) => handleOpenEditDrawer(row)}
            emptyState={{
              title: "No API keys found",
              description: "There are no API keys yet. Create one to get started.",
              actions: (
                <Button onClick={handleOpenCreateDrawer}>
                  <Icon name="plus" size={14} />
                  New API Key
                </Button>
              ),
            }}
          />
        </InfiniteScroll>
      </div>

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

