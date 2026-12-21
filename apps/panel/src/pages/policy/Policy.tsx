/**
 * @owner Kanan Gasimov
 * email: rio.kenan@gmail.com
 */

import React, { useCallback, useMemo, useState } from "react";
import {
  useGetPoliciesQuery,
  useCreatePolicyMutation,
  useUpdatePolicyMutation,
  useDeletePolicyMutation,
  useGetStatementsQuery,
  type Policy as PolicyType,
} from "../../store/api/policyApi";
import { Button, FlexElement, Icon, Table, type TableColumn } from "@spica/ui-kit";
import styles from "./Policy.module.scss";
import bucketStyles from "../bucket/Bucket.module.scss";
import PolicyDrawer, { type PolicyUpsertInput } from "./PolicyDrawer";
import { registerAllRenderers } from "./registerRenderers";
import { useModuleDataRegistry } from "./moduleRenderers";
import { useModuleStatements } from "./hook/useStatement";
import Confirmation from "../../components/molecules/confirmation/Confirmation";
import PolicyActionBar, { POLICY_FILTER_FIELDS } from "../../components/molecules/policy-action-bar/PolicyActionBar";
import { matchesConditions } from "../../components/prefabs/filter-panel/filterPanelUtils";
import type { FilterConditionRow } from "../../components/prefabs/filter-panel/types";
import { idOf, omitId, type SystemRecord } from "../../utils/recordKey";

registerAllRenderers();


export type PolicyItem = SystemRecord & {
  name: string;
  description: string;
  statement: { action: string; module: string; resource?: { include: string[]; exclude: string[] }; condition?: string }[];
  system?: boolean;
};

const Policy = () => {
  const { data: policies, isLoading } = useGetPoliciesQuery();

  const {data: statements} = useGetStatementsQuery();
  const [createPolicy] = useCreatePolicyMutation();
  const [updatePolicy] = useUpdatePolicyMutation();
  const [deletePolicy] = useDeletePolicyMutation();

  const [isOpen, setIsOpen] = useState(false);
  const [selectedPolicy, setSelectedPolicy] = useState<PolicyItem | null>(null);
  const [policyToDelete, setPolicyToDelete] = useState<PolicyItem | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [appliedConditions, setAppliedConditions] = useState<FilterConditionRow[]>([]);
  
  const modules = useModuleStatements(statements ?? []);
  const { moduleData, moduleDataElements } = useModuleDataRegistry();

  const filteredPolicies = useMemo(() => {
    let list = policies ?? [];
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      list = list.filter(
        (p) =>
          p.name?.toLowerCase().includes(q) ||
          p.description?.toLowerCase().includes(q) ||
          idOf(p)?.toLowerCase().includes(q)
      );
    }
    list = list.filter((p) => matchesConditions(p, appliedConditions, POLICY_FILTER_FIELDS));
    return list;
  }, [policies, searchQuery, appliedConditions]);


  const openCreatePolicy = useCallback(() => {
    setSelectedPolicy(null);
    setIsOpen(true);
  }, []);

  const openCreateFromPredefined = useCallback((policy: PolicyItem) => {
    setSelectedPolicy(omitId(policy));
    setIsOpen(true);
  }, []);

  const openEditPolicy = useCallback((policy: PolicyItem) => {
    setSelectedPolicy(policy);
    setIsOpen(true);
  }, []);

  const handleCloseDrawer = useCallback(() => {
    setIsOpen(false);
    setSelectedPolicy(null);
  }, []);

  const handleSave = useCallback(async (input: PolicyUpsertInput) => {
    try {
      const selectedPolicyId = idOf(selectedPolicy);
      if (selectedPolicy && selectedPolicyId) {
        await updatePolicy({
          id: selectedPolicyId,
          body: {
            name: input.name,
            description: input.description,
            statement: input.statement,
          },
        }).unwrap();
      } else {
        await createPolicy({
          name: input.name,
          description: input.description,
          statement: input.statement || [],
        }).unwrap();
      }
      handleCloseDrawer();
    } catch (error) {
      console.error("Failed to save policy:", error);
      alert("Failed to save policy. Please try again.");
    }
  }, [createPolicy, handleCloseDrawer, selectedPolicy, updatePolicy]);

  const handleDeleteClick = useCallback((policy: PolicyItem) => {
    setPolicyToDelete(policy);
  }, []);

  const handleConfirmDelete = useCallback(async () => {
    if (!policyToDelete) return;
    try {
      await deletePolicy(idOf(policyToDelete)!).unwrap();
      setPolicyToDelete(null);
    } catch (error) {
      console.error("Failed to delete policy:", error);
      setPolicyToDelete(null);
    }
  }, [deletePolicy, policyToDelete]);

  const handleCancelDelete = useCallback(() => {
    setPolicyToDelete(null);
  }, []);

  const columns: TableColumn<PolicyType>[] = useMemo(() => {
    return [
      {
        header: <FlexElement>#</FlexElement>,
        key: "recordId",
        width: "220px",
        minWidth: "160px",
        renderCell: ({ row }) => <span>{idOf(row)}</span>
      },
      {
        header: <FlexElement>Name</FlexElement>,
        key: "name",
        width: "260px",
        minWidth: "160px",
        renderCell: ({ row }) => (
          <span className={styles.descriptionCell} title={row.name}>
            {row.name}
          </span>
        )
      },
      {
        header: <FlexElement>Description</FlexElement>,
        key: "description",
        width: "420px",
        minWidth: "200px",
        renderCell: ({ row }) => (
          <span className={styles.descriptionCell} title={row.description || undefined}>
            {row.description || "—"}
          </span>
        )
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
            {row.system ? (
              <>
                <span title="Create new from this predefined policy">
                  <Button
                    variant="icon"
                    color="default"
                    className={styles.actionButton}
                    aria-label={`Create a new policy from ${row.name}`}
                    onClick={(event) => {
                      event.stopPropagation();
                      openCreateFromPredefined(row);
                    }}
                  >
                    <Icon name="layers" />
                  </Button>
                </span>
                <span title="Predefined policies can't be edited">
                  <Button
                    variant="icon"
                    color="default"
                    className={styles.actionButton}
                    aria-label={`${row.name} is predefined and can't be edited`}
                    aria-disabled="true"
                    onClick={(event) => event.stopPropagation()}
                  >
                    <Icon name="lock" />
                  </Button>
                </span>
              </>
            ) : (
              <>
                <Button
                  variant="icon"
                  color="default"
                  className={styles.actionButton}
                  title="Edit policy"
                  aria-label={`Edit ${row.name}`}
                  onClick={() => openEditPolicy(row)}
                >
                  <Icon name="pencil" />
                </Button>
                <Button
                  variant="icon"
                  color="danger"
                  className={styles.actionButton}
                  title="Delete policy"
                  aria-label={`Delete ${row.name}`}
                  onClick={() => handleDeleteClick(row)}
                >
                  <Icon name="delete" />
                </Button>
              </>
            )}
          </FlexElement>
        )
      }
    ];
  }, [handleDeleteClick, openCreateFromPredefined, openEditPolicy]);

  return (
    <div className={bucketStyles.container}>
      <PolicyActionBar
        onSearch={setSearchQuery}
        onAddPolicy={openCreatePolicy}
        onFilter={setAppliedConditions}
      />

      {moduleDataElements}
      <Table
        data={filteredPolicies}
        columns={columns}
        loading={isLoading}
        skeletonRowCount={10}
        emptyState={{
          title: "No policies found",
          description: "There are no policies yet. Create one to get started.",
          actions: (
            <Button onClick={openCreatePolicy}>
              <Icon name="plus" size={14} />
              Add Policy
            </Button>
          ),
        }}
      />

      <PolicyDrawer
        isOpen={isOpen}
        selectedPolicy={selectedPolicy}
        modules={modules}
        moduleData={moduleData}
        onSave={handleSave}
        onCancel={handleCloseDrawer}
      />

      {policyToDelete && (
        <Confirmation
          title="DELETE POLICY"
          description={
            <>
              <span>
                This action will permanently delete this policy and remove all associated permissions.
                This cannot be undone.
              </span>
              <span>
                Please type <strong>{policyToDelete.name}</strong> to confirm deletion.
              </span>
            </>
          }
          inputPlaceholder="Type Here"
          confirmCondition={(input) => input === policyToDelete.name}
          onConfirm={handleConfirmDelete}
          onCancel={handleCancelDelete}
          confirmLabel={<><Icon name="delete" /> Delete</>}
          cancelLabel={<><Icon name="close" /> Cancel</>}
          showInput
        />
      )}
    </div>
  );
};

export default Policy;
