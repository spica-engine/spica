import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Button, FlexElement, Icon, type TableColumn } from "@spica/ui-kit";
import {
  useGetIdentitiesQuery,
  useGetIdentityQuery,
  type Identity as IdentityType,
} from "../../store/api/identityApi";
import { useGetPoliciesQuery, type Policy } from "../../store/api/policyApi";
import DeleteIdentity from "../../components/prefabs/delete-identity/DeleteIdentity";
import { usePagedList } from "../../hooks/usePagedList";
import PagedTable from "../../components/organisms/paged-table/PagedTable";
import { buildSearchFilter } from "../../utils/accessListQuery";
import { policyDisplayName } from "../../utils/policyDisplayName";
import IdentityDrawer from "./IdentityDrawer";
import styles from "../shared/EntityPage.module.scss";
import bucketStyles from "../bucket/Bucket.module.scss";
import { useLocation, useNavigate } from "react-router-dom";
import IdentityActionBar from "../../components/molecules/identity-action-bar/IdentityActionBar";
import { idOf } from "../../utils/recordKey";
import type { FilterInput } from "../../utils/serializeFilter";

const PAGE_SIZE = 20;

const Identity = () => {
  const [skip, setSkip] = useState(0);
  const [searchQuery, setSearchQuery] = useState("");
  const [appliedFilter, setAppliedFilter] = useState<FilterInput | null>(null);
  const location = useLocation();
  const navigate = useNavigate();

  const openIdentityId = (location.state as { openIdentityId?: string })?.openIdentityId;

  const queryFilter = useMemo(
    () => buildSearchFilter("identifier", searchQuery, appliedFilter),
    [searchQuery, appliedFilter]
  );

  const { currentData: identityResponse, isLoading, isFetching } = useGetIdentitiesQuery(
    {
      paginate: true,
      limit: PAGE_SIZE,
      skip,
      ...(queryFilter ? { filter: queryFilter } : {}),
    },
    { refetchOnMountOrArgChange: true }
  );

  const {
    items: allItems,
    total,
    hasMore,
    isFetchingMore,
    loadMore,
    reset: resetList,
  } = usePagedList<IdentityType>({
    page: identityResponse?.data,
    total: identityResponse?.meta?.total,
    isFetching,
    pageSize: PAGE_SIZE,
    queryKey: JSON.stringify(queryFilter ?? null),
    skip,
    setSkip,
  });

  const { data: policies } = useGetPoliciesQuery();

  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [selectedIdentity, setSelectedIdentity] = useState<IdentityType | null>(null);
  const [profileIdentityId, setProfileIdentityId] = useState<string | null>(null);

  const { data: fetchedProfileIdentity } = useGetIdentityQuery(profileIdentityId!, {
    skip: !profileIdentityId,
  });

  const openDrawerForIdentity = useCallback((identityId: string) => {
    setProfileIdentityId(identityId);
  }, []);

  useEffect(() => {
    if (fetchedProfileIdentity) {
      setSelectedIdentity(fetchedProfileIdentity);
      setIsDrawerOpen(true);
      setProfileIdentityId(null);
    }
  }, [fetchedProfileIdentity]);

  useEffect(() => {
    if (openIdentityId) {
      openDrawerForIdentity(openIdentityId);
      navigate(location.pathname, {replace: true, state: {}});
    }
  }, [openIdentityId]);

  useEffect(() => {
    const handler = (e: Event) => {
      const identityId = (e as CustomEvent<{identityId: string}>).detail.identityId;
      openDrawerForIdentity(identityId);
    };
    window.addEventListener("open-identity-drawer", handler);
    return () => window.removeEventListener("open-identity-drawer", handler);
  }, [openDrawerForIdentity]);

  const policyNameMap = useMemo(() => {
    const map = new Map<string, string>();
    (policies ?? []).forEach((p: Policy) => map.set(idOf(p)!, policyDisplayName(p.name)));
    return map;
  }, [policies]);

  const handleOpenCreateDrawer = useCallback(() => {
    setSelectedIdentity(null);
    setIsDrawerOpen(true);
  }, []);

  const handleOpenEditDrawer = useCallback((identity: IdentityType) => {
    setSelectedIdentity(identity);
    setIsDrawerOpen(true);
  }, []);

  const handleCloseDrawer = useCallback(() => {
    setIsDrawerOpen(false);
    setSelectedIdentity(null);
    resetList();
  }, [resetList]);

  const columns: TableColumn<IdentityType>[] = useMemo(
    () => [
      {
        header: <FlexElement>#</FlexElement>,
        key: "recordId",
        width: "220px",
        minWidth: "220px",
        renderCell: ({ row }) => <span className={styles.ellipsisCell}>{idOf(row)}</span>,
      },
      {
        header: <FlexElement>Identifier</FlexElement>,
        key: "identifier",
        width: "240px",
        minWidth: "150px",
        renderCell: ({ row }) => (
          <span className={styles.ellipsisCell} title={row.identifier}>
            {row.identifier}
          </span>
        ),
      },
      {
        header: <FlexElement>Policies</FlexElement>,
        key: "policies",
        width: "300px",
        minWidth: "200px",
        renderCell: ({ row }) => {
          const policyNames = (row.policies ?? [])
            .map((id) => policyNameMap.get(id) || id)
            .join(", ");
          return (
            <span className={styles.ellipsisCell} title={policyNames}>
              {policyNames || "—"}
            </span>
          );
        },
      },
      {
        header: <FlexElement>Last Login</FlexElement>,
        key: "lastLogin",
        width: "180px",
        minWidth: "140px",
        renderCell: ({ row }) => (
          <span>
            {row.lastLogin ? new Date(row.lastLogin).toLocaleString() : "—"}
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
        width: "100px",
        minWidth: "100px",
        renderCell: ({ row }) => (
          <FlexElement dimensionX="fill" alignment="rightCenter" direction="horizontal">
            <Button
              variant="icon"
              color="default"
              className={styles.actionButton}
              title="Edit identity"
              aria-label={`Edit ${row.identifier}`}
              onClick={(e) => {
                e.stopPropagation();
                handleOpenEditDrawer(row);
              }}
            >
              <Icon name="pencil" />
            </Button>
            <DeleteIdentity identity={row} onDeleted={resetList}>
              {({ onOpen }) => (
                <Button
                  variant="icon"
                  color="danger"
                  className={styles.actionButton}
                  title="Delete identity"
                  aria-label={`Delete ${row.identifier}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpen(e);
                  }}
                >
                  <Icon name="delete" />
                </Button>
              )}
            </DeleteIdentity>
          </FlexElement>
        ),
      },
    ],
    [handleOpenEditDrawer, policyNameMap, resetList]
  );

  return (
    <div className={bucketStyles.container}>
      <IdentityActionBar
        onSearch={setSearchQuery}
        onNewIdentity={handleOpenCreateDrawer}
        onFilter={(filter) => {
          setAppliedFilter(filter);
          setSkip(0);
        }}
      />

      <PagedTable<IdentityType>
        columns={columns}
        data={allItems}
        loading={isLoading}
        skeletonRowCount={10}
        totalCount={total}
        hasMore={hasMore}
        isFetchingMore={isFetchingMore}
        onLoadMore={loadMore}
        itemNoun="identities"
        stickyLastColumn
        onRowClick={({ row }) => handleOpenEditDrawer(row)}
        emptyState={
          queryFilter
            ? {
                title: "No identities match",
                description: searchQuery.trim()
                  ? `No identity identifier contains “${searchQuery.trim()}”.`
                  : "No identities match the current filter.",
              }
            : {
                title: "No identities found",
                description: "There are no identities yet. Create one to get started.",
                actions: (
                  <Button onClick={handleOpenCreateDrawer}>
                    <Icon name="plus" size={14} />
                    New Identity
                  </Button>
                ),
              }
        }
      />

      <IdentityDrawer
        isOpen={isDrawerOpen}
        selectedIdentity={selectedIdentity}
        onClose={handleCloseDrawer}
      />
    </div>
  );
};

export default Identity;
