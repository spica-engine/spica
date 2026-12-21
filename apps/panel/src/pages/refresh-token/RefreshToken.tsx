import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Button, FlexElement, Icon, type TableColumn } from "@spica/ui-kit";
import debounce from "lodash/debounce";
import {
  useGetRefreshTokensQuery,
  useUpdateRefreshTokenMutation,
  useDeleteRefreshTokenMutation,
} from "../../store/api/refreshTokenApi";
import type { RefreshToken } from "../../store/api/refreshTokenApi";
import { useGetIdentitiesQuery } from "../../store/api/identityApi";
import Confirmation from "../../components/molecules/confirmation/Confirmation";
import PagedTable from "../../components/organisms/paged-table/PagedTable";
import SearchBar from "../../components/atoms/search-bar/SearchBar";
import { usePagedList } from "../../hooks/usePagedList";
import { usePrincipalKey } from "../../hooks/usePrincipalKey";
import { buildSearchFilter } from "../../utils/accessListQuery";
import actionBarStyles from "../../components/molecules/bucket-action-bar/BucketActionBar.module.scss";
import wrapStyles from "../../components/molecules/access-action-bar/AccessActionBar.module.scss";
import styles from "./RefreshToken.module.scss";
import sharedStyles from "../shared/EntityPage.module.scss";
import bucketStyles from "../bucket/Bucket.module.scss";
import { idOf } from "../../utils/recordKey";

const PAGE_SIZE = 20;
const SEARCH_DEBOUNCE_TIME = 400;
const MAX_SEARCH_IDENTITIES = 100;

function formatDate(value?: string | null): string {
  if (!value) return "—";
  return new Date(value).toLocaleString();
}

type PendingAction = { kind: "delete" | "disable" | "enable"; token: RefreshToken };

const RefreshTokenPage = () => {
  const principalKey = usePrincipalKey();
  const [skip, setSkip] = useState(0);
  const [searchInput, setSearchInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const isSearching = searchQuery.trim().length > 0;

  const debouncedSetSearch = useMemo(() => debounce(setSearchQuery, SEARCH_DEBOUNCE_TIME), []);
  useEffect(() => () => debouncedSetSearch.cancel(), [debouncedSetSearch]);

  const identitySearchFilter = useMemo(
    () => buildSearchFilter("identifier", searchQuery, null),
    [searchQuery]
  );
  const { currentData: matchedIdentities, isFetching: isSearchingIdentities } =
    useGetIdentitiesQuery(
      { limit: MAX_SEARCH_IDENTITIES, filter: identitySearchFilter ?? undefined },
      { skip: !isSearching }
    );

  const matchedIdentityIds = useMemo(
    () => (matchedIdentities?.data ?? []).map((identity) => idOf(identity)!),
    [matchedIdentities]
  );

  const tokenFilter = useMemo(
    () => (isSearching ? { identity: { $in: matchedIdentityIds } } : undefined),
    [isSearching, matchedIdentityIds]
  );

  const waitingForIdentities = isSearching && (!matchedIdentities || isSearchingIdentities);
  const noIdentityMatches = isSearching && !waitingForIdentities && matchedIdentityIds.length === 0;

  const {
    currentData: response,
    isLoading,
    isFetching,
  } = useGetRefreshTokensQuery(
    { limit: PAGE_SIZE, skip, sort: { created_at: -1 }, ...(tokenFilter ? { filter: tokenFilter } : {}) },
    { skip: waitingForIdentities || noIdentityMatches, refetchOnMountOrArgChange: true }
  );

  const {
    items,
    total,
    hasMore,
    isFetchingMore,
    loadMore,
  } = usePagedList<RefreshToken>({
    page: response?.data,
    total: response?.meta?.total,
    isFetching,
    pageSize: PAGE_SIZE,
    queryKey: JSON.stringify(tokenFilter ?? null),
    skip,
    setSkip,
  });

  const tokens = noIdentityMatches ? [] : items;

  const visibleIdentityIds = useMemo(
    () => Array.from(new Set(tokens.map((token) => token.identity).filter(Boolean))) as string[],
    [tokens]
  );
  const { data: identityLookup } = useGetIdentitiesQuery(
    {
      limit: visibleIdentityIds.length,
      filter: { [principalKey]: { $in: visibleIdentityIds } },
    },
    { skip: visibleIdentityIds.length === 0 }
  );

  const identifierById = useMemo(() => {
    const map = new Map<string, string>();
    (matchedIdentities?.data ?? []).forEach((identity) => map.set(idOf(identity)!, identity.identifier));
    (identityLookup?.data ?? []).forEach((identity) => map.set(idOf(identity)!, identity.identifier));
    return map;
  }, [identityLookup, matchedIdentities]);

  const [updateRefreshToken, { isLoading: isUpdating }] = useUpdateRefreshTokenMutation();
  const [deleteRefreshToken, { isLoading: isDeleting }] = useDeleteRefreshTokenMutation();
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const requestAction = useCallback((e: React.MouseEvent, action: PendingAction) => {
    e.stopPropagation();
    setActionError(null);
    setPendingAction(action);
  }, []);

  const handleConfirm = useCallback(async () => {
    if (!pendingAction) return;
    const id = idOf(pendingAction.token)!;
    try {
      if (pendingAction.kind === "delete") {
        await deleteRefreshToken(id).unwrap();
        setSkip(0);
      } else {
        await updateRefreshToken({ id, disabled: pendingAction.kind === "disable" }).unwrap();
      }
      setPendingAction(null);
    } catch (error: any) {
      setActionError(error?.data?.message ?? "The request failed. Please try again.");
    }
  }, [pendingAction, deleteRefreshToken, updateRefreshToken]);

  const handleCancel = useCallback(() => {
    setPendingAction(null);
    setActionError(null);
  }, []);

  const identityLabel = useCallback(
    (token: RefreshToken) => {
      if (token.identity) return identifierById.get(token.identity) ?? token.identity;
      return token.user ?? "—";
    },
    [identifierById]
  );

  const columns: TableColumn<RefreshToken>[] = useMemo(
    () => [
      {
        header: <FlexElement>Identity</FlexElement>,
        key: "identity",
        width: "260px",
        minWidth: "160px",
        renderCell: ({ row }) => {
          const label = identityLabel(row);
          const resolved = !!row.identity && identifierById.has(row.identity);
          return (
            <span
              className={`${sharedStyles.ellipsisCell} ${resolved ? "" : styles.idCell}`}
              title={row.identity ? `${label} (${row.identity})` : label}
            >
              {label}
            </span>
          );
        },
      },
      {
        header: <FlexElement>Created</FlexElement>,
        key: "created_at",
        width: "180px",
        minWidth: "140px",
        renderCell: ({ row }) => <span>{formatDate(row.created_at)}</span>,
      },
      {
        header: <FlexElement>Expires</FlexElement>,
        key: "expired_at",
        width: "180px",
        minWidth: "140px",
        renderCell: ({ row }) => <span>{formatDate(row.expired_at)}</span>,
      },
      {
        header: <FlexElement>Last used</FlexElement>,
        key: "last_used_at",
        width: "180px",
        minWidth: "140px",
        renderCell: ({ row }) => <span>{row.last_used_at ? formatDate(row.last_used_at) : "Never"}</span>,
      },
      {
        header: <FlexElement>Status</FlexElement>,
        key: "disabled",
        width: "120px",
        minWidth: "100px",
        renderCell: ({ row }) => (
          <span className={row.disabled ? styles.statusDisabled : styles.statusActive}>
            <span className={styles.statusDot} />
            {row.disabled ? "Disabled" : "Active"}
          </span>
        ),
      },
      {
        header: <FlexElement>Token ID</FlexElement>,
        key: "recordId",
        width: "120px",
        minWidth: "100px",
        renderCell: ({ row }) => (
          <span className={styles.idCell} title={idOf(row)}>
            …{idOf(row)!.slice(-8)}
          </span>
        ),
      },
      {
        header: (
          <FlexElement dimensionX="fill" alignment="rightCenter" direction="horizontal">
            Actions
          </FlexElement>
        ),
        key: "actions",
        width: "120px",
        minWidth: "120px",
        renderCell: ({ row }) => {
          const label = identityLabel(row);
          return (
            <FlexElement dimensionX="fill" alignment="rightCenter" direction="horizontal">
              <Button
                variant="icon"
                color="default"
                className={sharedStyles.actionButton}
                onClick={(e) => requestAction(e, { kind: row.disabled ? "enable" : "disable", token: row })}
                title={row.disabled ? "Enable token" : "Disable token"}
                aria-label={row.disabled ? `Enable refresh token of ${label}` : `Disable refresh token of ${label}`}
              >
                <Icon name={row.disabled ? "refresh" : "lock"} />
              </Button>
              <Button
                variant="icon"
                color="danger"
                className={sharedStyles.actionButton}
                onClick={(e) => requestAction(e, { kind: "delete", token: row })}
                title="Revoke token"
                aria-label={`Revoke refresh token of ${label}`}
              >
                <Icon name="delete" />
              </Button>
            </FlexElement>
          );
        },
      },
    ],
    [identityLabel, identifierById, requestAction]
  );

  const pendingLabel = pendingAction ? identityLabel(pendingAction.token) : "";

  return (
    <div className={bucketStyles.container}>
      <div className={`${actionBarStyles.container} ${wrapStyles.container}`}>
        <div className={`${actionBarStyles.toolbarLeft} ${wrapStyles.left}`}>
          <SearchBar
            className={`${actionBarStyles.searchBar} ${wrapStyles.search}`}
            loading={isSearching && (isSearchingIdentities || isFetching)}
            inputProps={{
              placeholder: "Search by identity",
              "aria-label": "Search refresh tokens by identity",
              value: searchInput,
              onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
                const value = e.target.value.trimStart();
                setSearchInput(value);
                debouncedSetSearch(value);
              },
              onKeyDown: (e: React.KeyboardEvent) => {
                if (e.key === "Enter") debouncedSetSearch.flush();
              },
            }}
          />
        </div>
      </div>

      <PagedTable<RefreshToken>
        data={tokens}
        columns={columns}
        loading={isLoading || waitingForIdentities}
        skeletonRowCount={10}
        totalCount={noIdentityMatches ? 0 : total}
        hasMore={!noIdentityMatches && hasMore}
        isFetchingMore={isFetchingMore}
        onLoadMore={loadMore}
        itemNoun="refresh tokens"
        stickyLastColumn
        emptyState={
          isSearching
            ? {
                title: "No refresh tokens match",
                description: `No identity matching “${searchQuery.trim()}” has a refresh token.`,
              }
            : {
                title: "No refresh tokens found",
                description: "There are no active refresh tokens.",
              }
        }
      />

      {pendingAction && (
        <Confirmation
          title={
            pendingAction.kind === "delete"
              ? "Revoke refresh token"
              : pendingAction.kind === "disable"
                ? "Disable refresh token"
                : "Enable refresh token"
          }
          description={
            pendingAction.kind === "delete" ? (
              <>
                This <b>permanently</b> revokes this refresh token of <b>{pendingLabel}</b>. It can no
                longer be used to obtain new access tokens.
              </>
            ) : pendingAction.kind === "disable" ? (
              <>
                <b>{pendingLabel}</b> won't be able to use this refresh token until it is enabled again.
              </>
            ) : (
              <>
                <b>{pendingLabel}</b> will be able to use this refresh token again.
              </>
            )
          }
          showInput={false}
          confirmLabel={
            pendingAction.kind === "delete" ? (
              <>
                <Icon name="delete" /> Revoke
              </>
            ) : pendingAction.kind === "disable" ? (
              "Disable"
            ) : (
              "Enable"
            )
          }
          onConfirm={handleConfirm}
          onCancel={handleCancel}
          loading={isDeleting || isUpdating}
          error={actionError}
        />
      )}
    </div>
  );
};

export default RefreshTokenPage;
