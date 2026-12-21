import React from "react";
import {Drawer, useInputRepresenter} from "@spica/ui-kit";
import type {ApiKey} from "../../store/api/apiKeyApi";
import {useApiKeyDrawer} from "../../hooks/useApiKeyDrawer";
import {BucketEntryActions} from "../../components/molecules/BucketEntryActions";
import {PolicyPicker} from "../../components/molecules/policy-picker";
import EntityDrawerHeader from "../../components/organisms/entity-drawer/EntityDrawerHeader";
import styles from "../../components/organisms/entity-drawer/EntityDrawer.module.scss";

type ApiKeyDrawerProps = {
  isOpen: boolean;
  selectedApiKey: ApiKey | null;
  onClose: () => void;
  onKeyCreated?: (key: string) => void;
};

const ApiKeyDrawer: React.FC<ApiKeyDrawerProps> = ({
  isOpen,
  selectedApiKey,
  onClose,
  onKeyCreated,
}) => {
  const {
    isEditMode,
    isSaving,
    formValues,
    formErrors,
    saveError,
    properties,
    policyChoices,
    handleChange,
    setPolicies,
    handleSave,
  } = useApiKeyDrawer({isOpen, selectedApiKey, onClose, onKeyCreated});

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
      size={380}
      isOpen={isOpen}
      onClose={onClose}
      showCloseButton={false}
      scrollableContentClassName={styles.scrollableWrapper}
    >
      <div className={styles.drawerContent}>
        <EntityDrawerHeader
          title={isEditMode ? "Edit API key" : "New API key"}
          subtitle={isEditMode ? selectedApiKey?.name : undefined}
          onClose={onClose}
        />

        <div className={styles.drawerBody}>
          {fields}
          {!formValues.expires_at && (
            <div className={styles.expirationWarning}>
              Keys without an expiration are not recommended. They are supported only for backward
              compatibility, and this will be removed in a future version.
            </div>
          )}
          <PolicyPicker
            options={policyChoices}
            value={(formValues.policies as string[] | undefined) ?? []}
            onChange={setPolicies}
            disabled={isSaving}
          />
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
};

export default ApiKeyDrawer;
