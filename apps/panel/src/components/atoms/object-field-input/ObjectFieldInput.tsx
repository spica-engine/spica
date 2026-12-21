import React, {useCallback, useMemo} from "react";
import {useInputRepresenter} from "@spica/ui-kit";
import type {
  TypeChangeEvent,
  TypeInputRepresenterError,
  TypeInputTypeMap,
  TypeProperties
} from "@spica/ui-kit/dist/custom-hooks/useInputRepresenter";
import JsonFieldInput from "../../molecules/json-field-input/JsonFieldInput";
import FieldShell from "../field-shell/FieldShell";
import styles from "./ObjectFieldInput.module.scss";

interface ObjectFieldInputProps {
  fieldKey: string;
  title?: string;
  description?: string;
  className?: string;
  value?: any;
  properties?: TypeProperties;
  errors?: TypeInputRepresenterError;
  onChange?: (event: TypeChangeEvent<any>) => void;
  typeOverrides?: Partial<TypeInputTypeMap>;
  errorClassName?: string;
}

const isPlainObject = (value: any): boolean =>
  value !== null && typeof value === "object" && !Array.isArray(value);

const ObjectFieldInput: React.FC<ObjectFieldInputProps> = ({
  fieldKey,
  title,
  description,
  className,
  value,
  properties,
  errors,
  onChange,
  typeOverrides,
  errorClassName
}) => {
  const hasDeclaredProperties = useMemo(
    () => !!properties && Object.keys(properties).length > 0,
    [properties]
  );

  const handleObjectChange = useCallback(
    (nextObject: any) => {
      onChange?.({key: fieldKey, value: nextObject});
    },
    [onChange, fieldKey]
  );

  const objectValue = isPlainObject(value) ? value : {};

  const nestedInputs = useInputRepresenter({
    properties: (hasDeclaredProperties ? properties : {}) as TypeProperties,
    value: objectValue,
    onChange: handleObjectChange,
    error: errors,
    typeOverrides,
    containerClassName: styles.child,
    errorClassName: errorClassName ?? styles.childError
  });

  if (!hasDeclaredProperties) {
    return (
      <JsonFieldInput
        fieldKey={fieldKey}
        title={title ?? ""}
        description={description}
        value={value}
        className={className}
        onChange={onChange}
      />
    );
  }

  return (
    <FieldShell label={title} description={description} className={className}>
      <div className={styles.body}>{nestedInputs}</div>
    </FieldShell>
  );
};

export default React.memo(ObjectFieldInput);
