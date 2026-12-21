import { useCallback, type Dispatch, type SetStateAction } from "react";
import type { TypeRepresenterValue } from "@spica/ui-kit/dist/custom-hooks/useInputRepresenter";
import { usePolicyOptions } from "./usePolicyOptions";

interface PolicyFormBindingsConfig {
  setFormValues: Dispatch<SetStateAction<TypeRepresenterValue>>;
  setFormErrors: Dispatch<SetStateAction<Record<string, string>>>;
}

export function usePolicyFormBindings({ setFormValues, setFormErrors }: PolicyFormBindingsConfig) {
  const policyChoices = usePolicyOptions();

  const handleChange = useCallback(
    ({ policies: _policies, ...fields }: TypeRepresenterValue) => {
      setFormValues((prev) => ({ ...prev, ...fields }));
      setFormErrors({});
    },
    [setFormValues, setFormErrors]
  );

  const setPolicies = useCallback(
    (policies: string[]) => {
      setFormValues((prev) => ({ ...prev, policies }));
    },
    [setFormValues]
  );

  return { policyChoices, handleChange, setPolicies };
}
