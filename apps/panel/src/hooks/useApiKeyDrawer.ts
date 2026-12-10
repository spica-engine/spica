import { useCallback, useEffect, useMemo, useState } from "react";
import type {
  TypeProperties,
  TypeRepresenterValue,
} from "oziko-ui-kit/dist/custom-hooks/useInputRepresenter";
import {
  useCreateApiKeyMutation,
  useUpdateApiKeyMutation,
  useAddApiKeyPolicyMutation,
  useRemoveApiKeyPolicyMutation,
  type ApiKey,
} from "../store/api/apiKeyApi";
import { usePolicyFormBindings } from "./usePolicyFormBindings";
import { idOf } from "../utils/recordKey";

interface UseApiKeyDrawerConfig {
  isOpen: boolean;
  selectedApiKey: ApiKey | null;
  onClose: () => void;
  onKeyCreated?: (key: string) => void;
}

export function useApiKeyDrawer({
  isOpen,
  selectedApiKey,
  onClose,
  onKeyCreated,
}: UseApiKeyDrawerConfig) {
  const [createApiKey, { isLoading: isCreating }] = useCreateApiKeyMutation();
  const [updateApiKey, { isLoading: isUpdating }] = useUpdateApiKeyMutation();
  const [addPolicy, { isLoading: isAddingPolicy }] = useAddApiKeyPolicyMutation();
  const [removePolicy, { isLoading: isRemovingPolicy }] = useRemoveApiKeyPolicyMutation();

  const isEditMode = !!idOf(selectedApiKey);

  const [formValues, setFormValues] = useState<TypeRepresenterValue>({
    name: "",
    description: "",
    active: true,
    expires_at: "",
    policies: [] as string[],
  });

  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const { policyOptions, policyLabels, handleChange, inputValues, setAllPolicies } =
    usePolicyFormBindings({ formValues, setFormValues, setFormErrors });
  const isSaving = isCreating || isUpdating || isAddingPolicy || isRemovingPolicy;

  useEffect(() => {
    if (isOpen) {
      if (selectedApiKey) {
        setFormValues({
          name: selectedApiKey.name ?? "",
          description: selectedApiKey.description ?? "",
          active: selectedApiKey.active ?? true,
          expires_at: selectedApiKey.expires_at ?? "",
          policies: selectedApiKey.policies ?? [],
        });
      } else {
        setFormValues({
          name: "",
          description: "",
          active: true,
          expires_at: "",
          policies: [],
        });
      }
      setFormErrors({});
    }
  }, [isOpen, selectedApiKey]);

  const properties: TypeProperties = useMemo(
    () => ({
      name: {
        type: "string",
        title: "Name",
        placeholder: "Enter API key name",
      },
      description: {
        type: "string",
        title: "Description",
        placeholder: "Enter description (optional)",
      },
      active: {
        type: "boolean",
        title: "Active",
      },
      expires_at: {
        type: "date",
        title: "Expires at (defaults to 90 days from now)",
      },
      policies: {
        type: "multiselect",
        title: "Policies",
        enum: policyLabels,
      },
    }),
    [policyLabels]
  );

  const handleSave = useCallback(async () => {
    const name = String(formValues.name ?? "").trim();

    if (!name) {
      setFormErrors({ name: "Name is required" });
      return;
    }

    try {
      const selectedPolicies = (formValues.policies as string[]) ?? [];
      const expiresAt = formValues.expires_at
        ? new Date(formValues.expires_at as string | Date)
        : null;
      const body = {
        name,
        description: String(formValues.description ?? "").trim(),
        active: formValues.active as boolean,
        ...(expiresAt && !Number.isNaN(expiresAt.getTime())
          ? { expires_at: expiresAt.toISOString() }
          : {}),
      };

      if (isEditMode && selectedApiKey && idOf(selectedApiKey)) {
        await updateApiKey({ id: idOf(selectedApiKey)!, body }).unwrap();

        const currentPolicies = selectedApiKey.policies ?? [];
        const toAdd = selectedPolicies.filter((p) => !currentPolicies.includes(p));
        const toRemove = currentPolicies.filter((p) => !selectedPolicies.includes(p));

        await Promise.all([
          ...toAdd.map((policyId) =>
            addPolicy({ id: idOf(selectedApiKey)!, policyId }).unwrap()
          ),
          ...toRemove.map((policyId) =>
            removePolicy({ id: idOf(selectedApiKey)!, policyId }).unwrap()
          ),
        ]);
      } else {
        const created = await createApiKey(body).unwrap();

        if (selectedPolicies.length > 0 && idOf(created)) {
          await Promise.all(
            selectedPolicies.map((policyId) =>
              addPolicy({ id: idOf(created)!, policyId }).unwrap()
            )
          );
        }

        if (created.key) {
          onKeyCreated?.(created.key);
        }
      }

      onClose();
    } catch (error: any) {
      const message =
        error?.data?.message || "Failed to save. Please try again.";
      alert(message);
    }
  }, [
    formValues,
    isEditMode,
    selectedApiKey,
    createApiKey,
    updateApiKey,
    addPolicy,
    removePolicy,
    onClose,
    onKeyCreated,
  ]);

  return {
    isEditMode,
    isSaving,
    formValues,
    inputValues,
    formErrors,
    properties,
    policyOptions,
    handleChange,
    setAllPolicies,
    handleSave,
  };
}
