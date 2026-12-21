import {useState, useEffect, useCallback, useRef} from "react";
import type {Properties} from "src/store/api/bucketApi";
import type {BucketEntryService} from "../services";
import type {ValidationErrors} from "../services";

export interface BucketEntryFormState {
  value: Record<string, any>;
  errors: ValidationErrors;
}

export interface BucketEntryFormActions {
  setValue: (value: Record<string, any>) => void;
  setErrors: (errors: ValidationErrors) => void;
  reset: () => void;
}

export interface UseBucketEntryFormProps {
  properties: Properties;
  requiredFields: string[];
  service: BucketEntryService;
}

export const useBucketEntryForm = ({
  properties,
  requiredFields,
  service
}: UseBucketEntryFormProps): [BucketEntryFormState, BucketEntryFormActions] => {
  const [value, setValue] = useState<Record<string, any>>(() =>
    service.generateInitialValues(properties)
  );
  const [errors, setErrors] = useState<ValidationErrors>({});
  const propertiesRef = useRef(properties);
  propertiesRef.current = properties;

  useEffect(() => {
    if (!errors || Object.keys(errors).length === 0) return;
    setErrors(service.validate(value, propertiesRef.current, requiredFields).errors);
  }, [value]);

  const reset = useCallback(() => {
    setValue(service.generateInitialValues(propertiesRef.current));
    setErrors({});
  }, [service]);

  return [
    {value, errors},
    {setValue, setErrors, reset}
  ];
};
