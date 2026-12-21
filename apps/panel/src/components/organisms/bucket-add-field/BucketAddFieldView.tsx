import {Button, FluidContainer, Icon, Tab, type IconName} from "@spica/ui-kit";
import {memo, useCallback, useEffect, useMemo, useRef, useState, type FC, type ReactNode} from "react";
import type {FormErrors} from "./BucketAddFieldBusiness";
import styles from "./BucketAddField.module.scss";
import type {PopupType} from "../../molecules/bucket-field-popup/BucketFieldConfigurationPopup";
import {useInputRepresenter} from "@spica/ui-kit";
import {FIELD_REGISTRY} from "../../../domain/fields/registry";
import type {TypeProperties} from "@spica/ui-kit/dist/custom-hooks/useInputRepresenter";
import type {FieldFormState} from "../../../domain/fields/types";
import {FieldKind, type InnerFieldFormState} from "../../../domain/fields/types";
import FieldSecurityEditor from "../../molecules/field-security-editor/FieldSecurityEditor";
import type {FieldSecurity} from "../../../domain/fields/field-acl";
import type {Properties} from "../../../store/api/bucketApi";
import BucketAddFieldBusiness from "./BucketAddFieldBusiness";
import {buildBuilderFieldOverrides} from "./builderFieldOverrides";

const INNER_FIELD_TYPES = Object.values(FIELD_REGISTRY).map(definition => ({
  kind: definition.kind,
  label: definition.display.label,
  icon: definition.display.icon as IconName
}));

const typeLabel = (kind: FieldKind) => FIELD_REGISTRY[kind]?.display.label ?? kind;

/** Lets the parent form know an inner-field editor is open with unsaved input. */
type DraftReporter = (draftId: string, isOpen: boolean) => void;

type InnerFieldProps = {
  field: InnerFieldFormState;
  onDraftChange: DraftReporter;
  highlightDraft: boolean;
  onSaveInnerField: (values: InnerFieldFormState) => void;
  onDeleteInnerField: (field: FieldFormState) => void;
  forbiddenFieldNames: string[];
};

const InnerField: FC<InnerFieldProps> = memo(
  ({field, onSaveInnerField, onDeleteInnerField, forbiddenFieldNames, onDraftChange, highlightDraft}) => {
    const [isEditing, setIsEditing] = useState(false);

    useEffect(() => {
      onDraftChange(`edit-${field.id}`, isEditing);
      return () => onDraftChange(`edit-${field.id}`, false);
    }, [isEditing, field.id, onDraftChange]);

    const handleSave = useCallback(
      (values: FieldFormState) => {
        onSaveInnerField({...values, id: field.id});
        setIsEditing(false);
      },
      [onSaveInnerField, field.id]
    );

    const nestedCount = field.innerFields?.length ?? 0;

    return (
      <div className={styles.innerField}>
        <div className={styles.innerFieldRow}>
          <span className={styles.innerFieldIcon}>
            <Icon name={FIELD_REGISTRY[field.type]?.display.icon as IconName} size="sm" />
          </span>
          <span className={styles.innerFieldName}>{field.fieldValues.title}</span>
          <span className={styles.innerFieldType}>
            {typeLabel(field.type)}
            {nestedCount > 0 && ` · ${nestedCount} inner`}
            {field.configurationValues?.requiredField && " · required"}
          </span>
          <div className={styles.innerFieldActions}>
            <button
              type="button"
              className={styles.iconButton}
              onClick={() => setIsEditing(prev => !prev)}
              aria-label={`Edit ${field.fieldValues.title}`}
              aria-expanded={isEditing}
            >
              <Icon name="pencil" size="sm" />
            </button>
            <button
              type="button"
              className={`${styles.iconButton} ${styles.danger}`}
              onClick={() => onDeleteInnerField(field)}
              aria-label={`Delete ${field.fieldValues.title}`}
            >
              <Icon name="delete" size="sm" />
            </button>
          </div>
        </div>
        {isEditing && (
          <div
            className={`${styles.nestedEditor} ${highlightDraft ? styles.draftOpen : ""}`}
            data-inner-draft
          >
            <BucketAddFieldBusiness
              fieldType={field.type}
              popupType="edit-inner-field"
              initialValues={field as FieldFormState}
              onSaveAndClose={handleSave}
              onClose={() => setIsEditing(false)}
              forbiddenFieldNames={forbiddenFieldNames.filter(
                name => name !== field.fieldValues.title
              )}
            />
          </div>
        )}
      </div>
    );
  }
);

type NewInnerFieldProps = {
  forbiddenFieldNames: string[];
  onCreate: (values: FieldFormState) => void;
  onDraftChange: DraftReporter;
  highlightDraft: boolean;
};

const NewInnerField: FC<NewInnerFieldProps> = ({
  forbiddenFieldNames,
  onCreate,
  onDraftChange,
  highlightDraft
}) => {
  const [isPicking, setIsPicking] = useState(false);
  const [kind, setKind] = useState<FieldKind | null>(null);

  useEffect(() => {
    onDraftChange("new", !!kind);
    return () => onDraftChange("new", false);
  }, [kind, onDraftChange]);

  const reset = () => {
    setKind(null);
    setIsPicking(false);
  };

  if (kind) {
    return (
      <div className={`${styles.nestedEditor} ${highlightDraft ? styles.draftOpen : ""}`} data-inner-draft>
        <BucketAddFieldBusiness
          fieldType={kind}
          popupType="add-inner-field"
          onSaveAndClose={values => {
            onCreate(values);
            reset();
          }}
          onClose={reset}
          forbiddenFieldNames={forbiddenFieldNames}
        />
      </div>
    );
  }

  if (isPicking) {
    return (
      <div className={styles.nestedEditor}>
        <div className={styles.typePickerHead}>
          <span>Choose the inner field type</span>
          <button type="button" className={styles.linkButton} onClick={reset}>
            Cancel
          </button>
        </div>
        <div className={styles.typePicker}>
          {INNER_FIELD_TYPES.map(type => (
            <button
              key={type.kind}
              type="button"
              className={styles.typeOption}
              onClick={() => setKind(type.kind)}
            >
              <Icon name={type.icon} size="sm" />
              {type.label}
            </button>
          ))}
        </div>
      </div>
    );
  }

  return (
    <button type="button" className={styles.addInnerField} onClick={() => setIsPicking(true)}>
      <Icon name="plus" size="sm" />
      Add inner field
    </button>
  );
};

type BucketAddFieldViewProps = {
  className?: string;
  formValues: FieldFormState;
  formErrors: FormErrors;
  error: string | null;
  mainFormInputProperties: TypeProperties;
  configurationInputProperties: TypeProperties;
  defaultInputProperty?: TypeProperties[keyof TypeProperties];
  presetInputProperties?: TypeProperties;
  multipleSelectionTabProperties?: TypeProperties;
  bucketProperties?: Properties;
  // Field-level ACL only applies to top-level bucket properties. Editors that reuse
  // an inner-field `popupType` to configure a top-level field (e.g. the diagram
  // inspector) set this explicitly; otherwise it is derived from `popupType`.
  isTopLevelField?: boolean;
  isLoading: boolean;
  handleFormValueChange: (
    values: FieldFormState,
    formValuesAttribute: keyof FieldFormState
  ) => void;
  handleSaveAndClose: () => void;
  handleCreateInnerField: (values: FieldFormState) => void;
  handleSaveInnerField: (values: InnerFieldFormState) => void;
  handleDeleteInnerField: (values: FieldFormState) => void;
  onCancel?: () => void;
  popupId?: string;
  type: FieldKind;
  popupType?: PopupType;
};

const BucketAddFieldView: FC<BucketAddFieldViewProps> = ({
  className,
  formValues,
  formErrors,
  error,
  mainFormInputProperties,
  configurationInputProperties,
  defaultInputProperty,
  presetInputProperties,
  multipleSelectionTabProperties,
  bucketProperties = {},
  isTopLevelField,
  isLoading,
  handleFormValueChange,
  handleSaveAndClose,
  handleCreateInnerField,
  handleSaveInnerField,
  handleDeleteInnerField,
  onCancel,
  type,
  popupType = "add-field"
}) => {
  const field = FIELD_REGISTRY[type as keyof typeof FIELD_REGISTRY];
  const isInner = popupType !== "add-field";
  const typeOverrides = useMemo(() => buildBuilderFieldOverrides(), []);

  const innerFieldExists = field?.requiresInnerFields?.(formValues) ?? false;

  const [activeTab, setActiveTab] = useState(0);

  // Inner-field editors that are open. Saving the outer field while one is open would
  // silently drop what was typed there, so the save asks for it to be finished first.
  const [openDrafts, setOpenDrafts] = useState<Set<string>>(() => new Set());
  const [draftWarning, setDraftWarning] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const handleDraftChange = useCallback<DraftReporter>((draftId, isOpen) => {
    setOpenDrafts(prev => {
      if (prev.has(draftId) === isOpen) return prev;
      const next = new Set(prev);
      if (isOpen) next.add(draftId);
      else next.delete(draftId);
      return next;
    });
  }, []);
  useEffect(() => {
    if (openDrafts.size === 0) setDraftWarning(false);
  }, [openDrafts]);

  const handleSaveClick = useCallback(() => {
    if (openDrafts.size > 0) {
      setDraftWarning(true);
      const draft = rootRef.current?.querySelector<HTMLElement>("[data-inner-draft]");
      draft?.scrollIntoView({block: "center", behavior: "smooth"});
      draft?.querySelector<HTMLElement>("input, textarea")?.focus({preventScroll: true});
      return;
    }
    handleSaveAndClose();
  }, [openDrafts, handleSaveAndClose]);

  const representerOptions = {
    errorClassName: styles.fieldError,
    containerClassName: styles.inputRow,
    typeOverrides
  };

  const mainFormInputs = useInputRepresenter({
    ...representerOptions,
    properties: mainFormInputProperties,
    value: formValues.fieldValues,
    onChange: values => handleFormValueChange(values, "fieldValues"),
    error: formErrors.fieldValues ?? {}
  });

  const configurationInputs = useInputRepresenter({
    ...representerOptions,
    properties: configurationInputProperties,
    value: formValues.configurationValues,
    onChange: values => handleFormValueChange(values, "configurationValues"),
    error: formErrors.configurationValues ?? {}
  });

  const defaultInput = useInputRepresenter({
    ...representerOptions,
    properties: defaultInputProperty ? ({default: defaultInputProperty} as TypeProperties) : {},
    value: defaultInputProperty ? {default: formValues.defaultValue} : {},
    onChange: values => handleFormValueChange(values.default, "defaultValue"),
    error: formErrors.defaultValue ?? {}
  });

  const presetInputs = useInputRepresenter({
    ...representerOptions,
    properties: presetInputProperties ?? {},
    value: formValues.presetValues ?? {},
    onChange: values => handleFormValueChange(values, "presetValues"),
    error: formErrors.presetValues ?? {}
  });

  const multipleSelectionTabInputs = useInputRepresenter({
    ...representerOptions,
    properties: multipleSelectionTabProperties ?? {},
    value: formValues.multipleSelectionTab ?? {},
    onChange: values => handleFormValueChange(values, "multipleSelectionTab"),
    error: formErrors.multipleSelectionTab ?? {}
  });

  const innerFieldNames = useMemo(
    () => formValues.innerFields?.map(f => f.fieldValues.title) || [],
    [formValues.innerFields]
  );

  const showSecurityTab = isTopLevelField ?? popupType === "add-field";

  const handleSecurityChange = useCallback(
    (next: FieldSecurity) =>
      handleFormValueChange(next as unknown as FieldFormState, "securityValues"),
    [handleFormValueChange]
  );

  const tabs: {label: string; content: ReactNode; errorKey?: keyof FormErrors}[] = [];
  if (innerFieldExists) {
    tabs.push({
      label: "Inner Fields",
      errorKey: "innerFields",
      content: (
        <div className={styles.tabPanel}>
          {formValues.innerFields?.length ? (
            <div className={styles.innerFieldList}>
              {formValues.innerFields.map(inner => (
                <InnerField
                  key={inner.id}
                  field={inner}
                  onDraftChange={handleDraftChange}
                  highlightDraft={draftWarning}
                  onSaveInnerField={handleSaveInnerField}
                  onDeleteInnerField={handleDeleteInnerField}
                  forbiddenFieldNames={innerFieldNames}
                />
              ))}
            </div>
          ) : (
            <div className={styles.emptyInnerFields}>No inner fields yet.</div>
          )}
          <NewInnerField
            forbiddenFieldNames={innerFieldNames}
            onCreate={handleCreateInnerField}
            onDraftChange={handleDraftChange}
            highlightDraft={draftWarning}
          />
        </div>
      )
    });
  }
  if (presetInputProperties) {
    tabs.push({
      label: "Presets",
      errorKey: "presetValues",
      content: <div className={styles.tabPanel}>{presetInputs}</div>
    });
  }
  if (type === FieldKind.Multiselect) {
    tabs.push({
      label: "Multiple Selection",
      errorKey: "multipleSelectionTab",
      content: <div className={styles.tabPanel}>{multipleSelectionTabInputs}</div>
    });
  }
  tabs.push({
    label: "Configuration",
    errorKey: "configurationValues",
    content: <div className={styles.tabPanel}>{configurationInputs}</div>
  });
  if (showSecurityTab) {
    tabs.push({
      label: "Security",
      content: (
        <div className={styles.tabPanel}>
          <FieldSecurityEditor
            value={formValues.securityValues}
            bucketProperties={bucketProperties}
            onChange={handleSecurityChange}
          />
        </div>
      )
    });
  }

  const tabItems = tabs.map((tab, index) => ({
    prefix: {children: tab.label, onClick: () => setActiveTab(index)}
  }));

  useEffect(() => {
    setActiveTab(0);
  }, [type]);

  const safeActiveTab = Math.min(activeTab, tabs.length - 1);

  const hasTabErrors = (key?: keyof FormErrors) => {
    const value = key ? formErrors[key] : undefined;
    return typeof value === "string" ? value.length > 0 : !!value && Object.keys(value).length > 0;
  };
  const erroredTab = tabs.findIndex(tab => hasTabErrors(tab.errorKey));
  const activeTabHasErrors = hasTabErrors(tabs[safeActiveTab]?.errorKey);

  useEffect(() => {
    if (erroredTab >= 0 && !activeTabHasErrors) setActiveTab(erroredTab);
  }, [formErrors]);
  const label = field?.display.label;

  return (
    <div
      ref={rootRef}
      className={`${styles.contentContainer} ${isInner ? styles.innerForm : ""} ${className || ""}`}
    >
      <div className={styles.header}>
        <span className={styles.headerIcon}>
          <Icon name={field?.display.icon as IconName} />
        </span>
        <span className={styles.headerTitle}>
          {isInner
            ? `${popupType === "edit-inner-field" ? "Edit" : "New"} inner ${label} field`
            : label}
        </span>
      </div>
      <div className={styles.formSection}>{mainFormInputs}</div>
      {tabs.length > 0 && (
        <Tab
          type="underline"
          indicatorMode="fit"
          dimensionX="fill"
          items={tabItems}
          value={safeActiveTab}
          onChange={setActiveTab}
          className={styles.tab}
        />
      )}
      {tabs[safeActiveTab]?.content}
      {defaultInput.length > 0 && <div className={styles.formSection}>{defaultInput}</div>}
      <div className={styles.footer}>
        {/* Inside the footer, which stays on screen, so a blocked save always says why. */}
        {(draftWarning || error || formErrors.innerFields) && (
          <div className={`${styles.formError} ${styles.footerError}`} role="alert">
            {draftWarning
              ? 'Finish the open inner field first: press "Save inner field" or Cancel in it.'
              : error || formErrors.innerFields}
          </div>
        )}
        {onCancel && (
          <Button color="default" variant="outlined" onClick={onCancel} disabled={isLoading}>
            Cancel
          </Button>
        )}
        <Button onClick={handleSaveClick} loading={isLoading} disabled={isLoading}>
          <FluidContainer
            prefix={{children: <Icon name="save" size="sm" />}}
            root={{children: isInner ? "Save inner field" : "Save and close"}}
          />
        </Button>
      </div>
    </div>
  );
};

export default memo(BucketAddFieldView);
