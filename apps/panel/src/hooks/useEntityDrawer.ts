import { useCallback, useEffect, useMemo, useState } from "react";
import { usePolicyFormBindings } from "./usePolicyFormBindings";
import type { TypeProperties, TypeRepresenterValue } from "@spica/ui-kit/dist/custom-hooks/useInputRepresenter";
import { idOf, type SystemRecord } from "../utils/recordKey";
import { NAME_MIN_LENGTH, PASSWORD_MIN_LENGTH, validateName, validatePassword } from "../utils/credentialRules";

export interface EntityWithPolicies extends SystemRecord {
  policies?: string[];
  [key: string]: any;
}

interface UseEntityDrawerConfig<TEntity extends EntityWithPolicies> {
  isOpen: boolean;
  selectedEntity: TEntity | null;
  nameField: string;
  createMutation: (arg: any) => { unwrap: () => Promise<TEntity> };
  updateMutation: (arg: any) => { unwrap: () => Promise<TEntity> };
  addPolicyMutation: (arg: any) => { unwrap: () => Promise<any> };
  removePolicyMutation: (arg: any) => { unwrap: () => Promise<any> };
  isCreating: boolean;
  isUpdating: boolean;
  onClose: () => void;
}

export function useEntityDrawer<TEntity extends EntityWithPolicies>({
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
}: UseEntityDrawerConfig<TEntity>) {
  const isEditMode = !!idOf(selectedEntity);

  const [formValues, setFormValues] = useState<TypeRepresenterValue>({
    [nameField]: "",
    password: "",
    policies: [] as string[],
  });

  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const { policyChoices, handleChange, setPolicies } = usePolicyFormBindings({
    setFormValues,
    setFormErrors,
  });
  const [isSavingPolicies, setIsSavingPolicies] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const nameLabel = nameField.charAt(0).toUpperCase() + nameField.slice(1);
  const isSaving = isCreating || isUpdating || isSavingPolicies;

  useEffect(() => {
    if (isOpen) {
      if (selectedEntity) {
        setFormValues({
          [nameField]: selectedEntity[nameField] ?? "",
          password: "",
          policies: selectedEntity.policies ?? [],
        });
      } else {
        setFormValues({
          [nameField]: "",
          password: "",
          policies: [],
        });
      }
      setFormErrors({});
      setSaveError(null);
    }
  }, [isOpen, selectedEntity, nameField]);

  const properties: TypeProperties = useMemo(() => ({
    [nameField]: {
      type: "string",
      title: nameLabel,
      placeholder: `At least ${NAME_MIN_LENGTH} characters`,
    },
    password: {
      type: "string",
      inputType: "password",
      title: isEditMode ? "New password" : "Password",
      description: isEditMode ? "Leave empty to keep the current password." : "",
      placeholder: `At least ${PASSWORD_MIN_LENGTH} characters`,
    },
  }), [nameField, nameLabel, isEditMode]);

  const handleSave = useCallback(async () => {
    const errors: Record<string, string> = {};
    const nameValue = String(formValues[nameField] ?? "").trim();
    const password = String(formValues.password ?? "");

    const nameError = validateName(nameLabel, nameValue);
    if (nameError) errors[nameField] = nameError;
    const passwordError = validatePassword(password, !isEditMode);
    if (passwordError) errors.password = passwordError;

    if (Object.keys(errors).length > 0) {
      setFormErrors(errors);
      return;
    }

    setSaveError(null);
    try {
      const selectedPolicies = (formValues.policies as string[]) ?? [];

      if (isEditMode && selectedEntity && idOf(selectedEntity)) {
        const body: Record<string, any> = { [nameField]: nameValue };
        if (password) body.password = password;
        await updateMutation({ id: idOf(selectedEntity)!, body }).unwrap();

        const existingPolicies = selectedEntity.policies ?? [];
        const toAdd = selectedPolicies.filter((p) => !existingPolicies.includes(p));
        const toRemove = existingPolicies.filter((p) => !selectedPolicies.includes(p));

        setIsSavingPolicies(true);
        try {
          await Promise.all([
            ...toAdd.map((policyId) => addPolicyMutation({ id: idOf(selectedEntity)!, policyId }).unwrap()),
            ...toRemove.map((policyId) => removePolicyMutation({ id: idOf(selectedEntity)!, policyId }).unwrap()),
          ]);
        } finally {
          setIsSavingPolicies(false);
        }
      } else {
        const createBody: Record<string, any> = { [nameField]: nameValue, password };
        const created = await createMutation(createBody).unwrap();

        if (selectedPolicies.length > 0 && idOf(created)) {
          setIsSavingPolicies(true);
          try {
            await Promise.all(
              selectedPolicies.map((policyId) => addPolicyMutation({ id: idOf(created)!, policyId }).unwrap())
            );
          } finally {
            setIsSavingPolicies(false);
          }
        }
      }
      onClose();
    } catch (error: any) {
      setSaveError(error?.data?.message || "Couldn't save. Please try again.");
    }
  }, [formValues, isEditMode, selectedEntity, nameField, nameLabel, createMutation, updateMutation, addPolicyMutation, removePolicyMutation, onClose]);

  return {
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
  };
}
