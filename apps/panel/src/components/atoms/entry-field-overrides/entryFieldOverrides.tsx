import type {TypeInputTypeMap} from "@spica/ui-kit/dist/custom-hooks/useInputRepresenter";
import JsonFieldInput from "../../molecules/json-field-input/JsonFieldInput";
import ArrayFieldInput from "../array-field-input/ArrayFieldInput";
import ObjectFieldInput from "../object-field-input/ObjectFieldInput";
import AutoRelationFieldInput from "../../molecules/auto-relation-field-input/AutoRelationFieldInput";
import StorageFieldInput from "../storage-field-input/StorageFieldInput";
import LocationFieldInput from "../location-field-input/LocationFieldInput";
import RichTextFieldInput from "../richtext-field-input/RichTextFieldInput";
import {
  BooleanFieldInput,
  ColorFieldInput,
  DateFieldInput,
  NumberFieldInput,
  SelectFieldInput,
  StringFieldInput,
  TextareaFieldInput
} from "../scalar-field-inputs/ScalarFieldInputs";

type Overrides = Partial<TypeInputTypeMap>;

export type EntryFieldOverrideOptions = {
  renderRelation?: (props: any, fieldKey: string) => React.ReactNode;
  errorClassName?: string;
};

export function buildEntryFieldOverrides(options: EntryFieldOverrideOptions = {}): Overrides {
  const overrides: Overrides = {};
  const typed = overrides as Record<string, (props: any) => React.ReactNode>;

  typed.string = ({key, ...props}) => <StringFieldInput {...props} fieldKey={key} />;
  typed.textarea = ({key, ...props}) => <TextareaFieldInput {...props} fieldKey={key} />;
  typed.number = ({key, ...props}) => <NumberFieldInput {...props} fieldKey={key} />;
  typed.boolean = ({key, ...props}) => <BooleanFieldInput {...props} fieldKey={key} />;
  typed.date = ({key, ...props}) => <DateFieldInput {...props} fieldKey={key} />;
  typed.color = ({key, ...props}) => <ColorFieldInput {...props} fieldKey={key} />;
  typed.select = ({key, ...props}) => <SelectFieldInput {...props} fieldKey={key} />;
  typed.multiselect = ({key, ...props}) => (
    <SelectFieldInput {...props} fieldKey={key} multiple maxCount={props.maxItems} />
  );
  typed.location = ({key, ...props}) => <LocationFieldInput {...props} fieldKey={key} />;
  typed.richtext = ({key, ...props}) => <RichTextFieldInput {...props} fieldKey={key} />;
  typed.storage = ({key, ...props}) => <StorageFieldInput {...props} fieldKey={key} />;
  typed.json = ({key, ...props}) => <JsonFieldInput {...props} fieldKey={key} />;
  typed.relation = ({key, ...props}) =>
    options.renderRelation ? (
      options.renderRelation(props, key)
    ) : (
      <AutoRelationFieldInput {...props} fieldKey={key} />
    );
  typed.array = ({key, ...props}) => (
    <ArrayFieldInput {...props} fieldKey={key} typeOverrides={overrides} />
  );
  typed.object = ({key, ...props}) => (
    <ObjectFieldInput
      {...props}
      fieldKey={key}
      typeOverrides={overrides}
      errorClassName={options.errorClassName}
    />
  );

  return overrides;
}
