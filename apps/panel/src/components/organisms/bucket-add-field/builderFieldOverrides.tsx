import type {TypeInputTypeMap} from "@spica/ui-kit/dist/custom-hooks/useInputRepresenter";
import {
  BooleanFieldInput,
  ChipFieldInput,
  DateFieldInput,
  NumberFieldInput,
  SelectFieldInput,
  StringFieldInput,
  TextareaFieldInput
} from "../../atoms/scalar-field-inputs/ScalarFieldInputs";

export function buildBuilderFieldOverrides(): Partial<TypeInputTypeMap> {
  const overrides: Record<string, (props: any) => React.ReactNode> = {
    string: ({key, ...props}) => <StringFieldInput {...props} fieldKey={key} />,
    textarea: ({key, ...props}) => <TextareaFieldInput {...props} fieldKey={key} />,
    number: ({key, ...props}) => <NumberFieldInput {...props} fieldKey={key} />,
    date: ({key, ...props}) => <DateFieldInput {...props} fieldKey={key} />,
    boolean: ({key, ...props}) => <BooleanFieldInput {...props} fieldKey={key} inline />,
    select: ({key, ...props}) => <SelectFieldInput {...props} fieldKey={key} />,
    chip: ({key, ...props}) => <ChipFieldInput {...props} fieldKey={key} />
  };
  return overrides as Partial<TypeInputTypeMap>;
}
