import React, { useCallback, useMemo, useState } from "react";
import { Button, FlexElement, Icon, type TableColumn } from "@spica/ui-kit";
import { Link } from "react-router-dom";
import {
  useGetUsersQuery,
  type User as UserType,
} from "../../store/api/userApi";
import { useGetPoliciesQuery, type Policy } from "../../store/api/policyApi";
import DeleteUser from "../../components/prefabs/delete-user/DeleteUser";
import { usePagedList } from "../../hooks/usePagedList";
import PagedTable from "../../components/organisms/paged-table/PagedTable";
import { buildSearchFilter } from "../../utils/accessListQuery";
import { policyDisplayName } from "../../utils/policyDisplayName";
import UserDrawer from "./UserDrawer";
import UserActionBar from "../../components/molecules/user-action-bar/UserActionBar";
import bucketStyles from "../bucket/Bucket.module.scss";
import styles from "../shared/EntityPage.module.scss";
import { idOf } from "../../utils/recordKey";
import type { FilterInput } from "../../utils/serializeFilter";

const PAGE_SIZE = 20;

const User = () => {
  const [skip, setSkip] = useState(0);
  const [searchQuery, setSearchQuery] = useState("");
  const [appliedFilter, setAppliedFilter] = useState<FilterInput | null>(null);

  const queryFilter = useMemo(
    () => buildSearchFilter("username", searchQuery, appliedFilter),
    [searchQuery, appliedFilter]
  );

  const { currentData: userResponse, isLoading, isFetching } = useGetUsersQuery(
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
  } = usePagedList<UserType>({
    page: userResponse?.data,
    total: userResponse?.meta?.total,
    isFetching,
    pageSize: PAGE_SIZE,
    queryKey: JSON.stringify(queryFilter ?? null),
    skip,
    setSkip,
  });

  const { data: policies } = useGetPoliciesQuery();

  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [selectedUser, setSelectedUser] = useState<UserType | null>(null);

  const policyNameMap = useMemo(() => {
    const map = new Map<string, string>();
    (policies ?? []).forEach((p: Policy) => map.set(idOf(p)!, policyDisplayName(p.name)));
    return map;
  }, [policies]);

  const handleOpenCreateDrawer = useCallback(() => {
    setSelectedUser(null);
    setIsDrawerOpen(true);
  }, []);

  const handleOpenEditDrawer = useCallback((user: UserType) => {
    setSelectedUser(user);
    setIsDrawerOpen(true);
  }, []);

  const handleCloseDrawer = useCallback(() => {
    setIsDrawerOpen(false);
    setSelectedUser(null);
    resetList();
  }, [resetList]);

  const columns: TableColumn<UserType>[] = useMemo(
    () => [
      {
        header: <FlexElement>#</FlexElement>,
        key: "recordId",
        width: "220px",
        minWidth: "220px",
        renderCell: ({ row }) => <span className={styles.ellipsisCell}>{idOf(row)}</span>,
      },
      {
        header: <FlexElement>Username</FlexElement>,
        key: "username",
        width: "240px",
        minWidth: "150px",
        renderCell: ({ row }) => (
          <span className={styles.ellipsisCell} title={row.username}>
            {row.username}
          </span>
        ),
      },
      {
        header: <FlexElement>Policies</FlexElement>,
        key: "policies",
        width: "250px",
        minWidth: "200px",
        renderCell: ({ row }) => {
          const policyNames = (row.policies ?? [])
            .map((id) => policyNameMap.get(id) || id)
            .join(", ");
          return (
            <span className={styles.policiesCell} title={policyNames}>
              {policyNames || "—"}
            </span>
          );
        },
      },
      {
        header: <FlexElement>Sign-up Strategy</FlexElement>,
        key: "signUpStrategy",
        width: "180px",
        minWidth: "140px",
        renderCell: ({ row }) =>
          row.signUpStrategy ? (
            <Link
              to={`/passport/strategy?id=${idOf(row.signUpStrategy)}`}
              className={styles.entityLink}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => e.stopPropagation()}
            >
              {row.signUpStrategy.title}
            </Link>
          ) : (
            <span>—</span>
          ),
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
              title="Edit user"
              aria-label={`Edit ${row.username}`}
              onClick={(e) => {
                e.stopPropagation();
                handleOpenEditDrawer(row);
              }}
            >
              <Icon name="pencil" />
            </Button>
            <DeleteUser user={row} onDeleted={resetList}>
              {({ onOpen }) => (
                <Button
                  variant="icon"
                  color="danger"
                  className={styles.actionButton}
                  title="Delete user"
                  aria-label={`Delete ${row.username}`}
                  onClick={onOpen}
                >
                  <Icon name="delete" />
                </Button>
              )}
            </DeleteUser>
          </FlexElement>
        ),
      },
    ],
    [handleOpenEditDrawer, policyNameMap, resetList]
  );

  return (
    <div className={bucketStyles.container}>
      <UserActionBar
        onSearch={setSearchQuery}
        onNewUser={handleOpenCreateDrawer}
        onFilter={(filter) => {
          setAppliedFilter(filter);
          setSkip(0);
        }}
      />

      <PagedTable<UserType>
        columns={columns}
        data={allItems}
        loading={isLoading}
        skeletonRowCount={10}
        totalCount={total}
        hasMore={hasMore}
        isFetchingMore={isFetchingMore}
        onLoadMore={loadMore}
        itemNoun="users"
        stickyLastColumn
        onRowClick={({ row }) => handleOpenEditDrawer(row)}
        emptyState={
          queryFilter
            ? {
                title: "No users match",
                description: searchQuery.trim()
                  ? `No username contains “${searchQuery.trim()}”.`
                  : "No users match the current filter.",
              }
            : {
                title: "No users found",
                description: "There are no users yet. Create one to get started.",
                actions: (
                  <Button onClick={handleOpenCreateDrawer}>
                    <Icon name="plus" size={14} />
                    New User
                  </Button>
                ),
              }
        }
      />

      <UserDrawer
        isOpen={isDrawerOpen}
        selectedUser={selectedUser}
        onClose={handleCloseDrawer}
      />
    </div>
  );
};

export default User;
