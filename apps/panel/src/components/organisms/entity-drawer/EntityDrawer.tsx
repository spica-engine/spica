import React from "react";
import { Drawer, useInputRepresenter } from "@spica/ui-kit";
import { useEntityDrawer, type EntityWithPolicies } from "../../../hooks/useEntityDrawer";
import styles from "./EntityDrawer.module.scss";
import { PolicyPicker } from "../../molecules/policy-picker";
import { BucketEntryActions } from "../../molecules/BucketEntryActions/BucketEntryActions";
import EntityDrawerHeader from "./EntityDrawerHeader";
import { useDrawerWidth } from "../BucketEntryDrawer/useDrawerWidth";

const ENTITY_DRAWER_WIDTH_PX = 380;

type EntityDrawerProps<TEntity extends EntityWithPolicies> = {
  isOpen: boolean;
  selectedEntity: TEntity | null;
  onClose: () => void;
  entityLabel: string;
  nameField: string;
  createMutation: (arg: any) => { unwrap: () => Promise<TEntity> };
  updateMutation: (arg: any) => { unwrap: () => Promise<TEntity> };
  addPolicyMutation: (arg: any) => { unwrap: () => Promise<any> };
  removePolicyMutation: (arg: any) => { unwrap: () => Promise<any> };
  isCreating: boolean;
  isUpdating: boolean;
  extraContent?: React.ReactNode;
};

function EntityDrawer<TEntity extends EntityWithPolicies>({
  isOpen,
  selectedEntity,
  onClose,
  entityLabel,
  nameField,
  createMutation,
  updateMutation,
  addPolicyMutation,
  removePolicyMutation,
  isCreating,
  isUpdating,
  extraContent,
}: EntityDrawerProps<TEntity>) {
  const drawerWidth = useDrawerWidth(ENTITY_DRAWER_WIDTH_PX);

  const {
    isEditMode,
    isSaving,
    formValues,
    policyChoices,
    formErrors,
    saveError,
    properties,
    handleChange,
    setPolicies,
    handleSave,
  } = useEntityDrawer<TEntity>({
    isOpen,
    selectedEntity,
    nameField,
    createMutation,
    updateMutation,
    addPolicyMutation,
    removePolicyMutation,
    isCreating,
    isUpdating,
    onClose,
  });

  const fields = useInputRepresenter({
    properties,
    value: formValues,
    onChange: handleChange,
    error: formErrors,
    errorClassName: styles.error,
    containerClassName: styles.inputFieldContainer,
  });

  return (
    <Drawer
      placement="right"
      size={drawerWidth}
      isOpen={isOpen}
      onClose={onClose}
      showCloseButton={false}
      scrollableContentClassName={styles.scrollableWrapper}
    >
      <div className={styles.drawerContent}>
        <EntityDrawerHeader
          title={isEditMode ? `Edit ${entityLabel.toLowerCase()}` : `New ${entityLabel.toLowerCase()}`}
          subtitle={isEditMode ? (selectedEntity as any)?.[nameField] : undefined}
          onClose={onClose}
        />

        <div className={styles.drawerBody}>
          {fields}
          <PolicyPicker
            options={policyChoices}
            value={(formValues.policies as string[] | undefined) ?? []}
            onChange={setPolicies}
            disabled={isSaving}
          />
          {extraContent}
        </div>

        {saveError && (
          <div className={styles.drawerFooterError} role="alert">
            {saveError}
          </div>
        )}
        <BucketEntryActions
          onSubmit={handleSave}
          onCancel={onClose}
          isLoading={isSaving}
          submitButtonText={isEditMode ? "Save changes" : "Save and close"}
        />
      </div>
    </Drawer>
  );
}

export default EntityDrawer;
