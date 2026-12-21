import type {ConfigSchemaProperty} from "../../../store/api/configApi";
import SchemaField from "../../molecules/schema-field/SchemaField";
import type {ConfigFieldErrors} from "../../../pages/config/configValidation";
import {ConfigFieldErrorsContext} from "./ConfigFieldErrorsContext";

type BatchUpdater = (updater: (prev: Record<string, unknown>) => Record<string, unknown>) => void;

type SchemaFormRendererProps = {
  schema: ConfigSchemaProperty;
  options: Record<string, unknown>;
  onBatchUpdate: BatchUpdater;
  onUpdate: (path: string, value: unknown) => void;
  errors?: ConfigFieldErrors;
};

const NO_ERRORS: ConfigFieldErrors = {};

const SchemaFormRenderer = ({schema, options, onBatchUpdate, onUpdate, errors = NO_ERRORS}: SchemaFormRendererProps) => {
  if (!schema || !schema.properties) return null;

  return (
    <ConfigFieldErrorsContext.Provider value={errors}>
      {Object.entries(schema.properties).map(([key, propSchema]) => (
        <SchemaField
          key={key}
          path={key}
          schema={propSchema}
          options={options}
          onBatchUpdate={onBatchUpdate}
          onUpdate={onUpdate}
        />
      ))}
    </ConfigFieldErrorsContext.Provider>
  );
};

export default SchemaFormRenderer;
