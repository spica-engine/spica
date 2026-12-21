import { useMemo } from "react";
import { useGetPoliciesQuery } from "../store/api/policyApi";
import { idOf } from "../utils/recordKey";
import { policyDisplayName } from "../utils/policyDisplayName";
import type { PolicyOption } from "../components/molecules/policy-picker";

export function usePolicyOptions(): PolicyOption[] {
  const { data: policies } = useGetPoliciesQuery();

  return useMemo(() => {
    const list = policies ?? [];
    const nameCounts = new Map<string, number>();
    list.forEach((p) => {
      const name = policyDisplayName(p.name);
      nameCounts.set(name, (nameCounts.get(name) ?? 0) + 1);
    });

    return list.map((p) => {
      const name = policyDisplayName(p.name);
      return { id: idOf(p)!, label: nameCounts.get(name)! > 1 ? `${name} (${idOf(p)})` : name };
    });
  }, [policies]);
}
