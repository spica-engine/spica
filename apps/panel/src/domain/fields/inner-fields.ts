import {initForm} from ".";
import {FieldKind, type FieldFormState, type InnerFieldFormState} from "./types";

export function addInnerField(
  parent: FieldFormState,
  kind: FieldKind,
  initialValues?: FieldFormState
): FieldFormState {
  const child = initForm(kind, initialValues);
  const nextChild = {
    ...child,
    ...(initialValues?.innerFields ? {innerFields: initialValues.innerFields} : {}),
    ...(initialValues?.securityValues ? {securityValues: initialValues.securityValues} : {}),
    id: crypto.randomUUID()
  };
  return {
    ...parent,
    innerFields: [...(parent.innerFields || []), nextChild]
  } as FieldFormState;
}

export function updateInnerField(parent: FieldFormState, updated: InnerFieldFormState): FieldFormState {
  if (!parent.innerFields) return parent;
  return {
    ...parent,
    innerFields: parent.innerFields.map(f => (f.id === updated.id ? updated : f))
  } as FieldFormState;
}

export function removeInnerField(parent: FieldFormState, childId: string): FieldFormState {
  if (!parent.innerFields) return parent;
  return {
    ...parent,
    innerFields: parent.innerFields.filter(f => f.id !== childId)
  } as FieldFormState;
}
