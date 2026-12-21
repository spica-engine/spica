/**
 * Field Registry
 * ------------------------------------------------------------
 * Central access to field definitions. Each definition encapsulates
 * defaults, property construction, parsing, formatting and validation.
 */

import type {BucketType, Property} from "src/store/api/bucketApi";
import {BASE_FORM_DEFAULTS, freezeFormDefaults} from "./defaults";
import {toGeoPoint} from "./location";
import {buildAclExpression} from "./field-acl";
import {applyPresetLogic} from "./presets";
import {
  type FieldDefinition,
  type ObjectInputRelationHandlers,
  type TypeProperty,
  type FieldCreationFormProperties,
  type FieldFormState,
  FieldKind,
  type RelationInputRelationHandlers
} from "./types";
import {
  runYupValidation,
  STRING_FIELD_CREATION_FORM_SCHEMA,
  NUMBER_FIELD_CREATION_FORM_SCHEMA,
  BOOLEAN_FIELD_CREATION_FORM_SCHEMA,
  DATE_FIELD_CREATION_FORM_SCHEMA,
  TEXTAREA_FIELD_CREATION_FORM_SCHEMA,
  MULTISELECT_FIELD_CREATION_FORM_SCHEMA,
  RELATION_FIELD_CREATION_FORM_SCHEMA,
  LOCATION_FIELD_CREATION_FORM_SCHEMA,
  ARRAY_FIELD_CREATION_FORM_SCHEMA,
  OBJECT_FIELD_CREATION_FORM_SCHEMA,
  FILE_FIELD_CREATION_FORM_SCHEMA,
  RICHTEXT_FIELD_CREATION_FORM_SCHEMA,
  JSON_FIELD_CREATION_FORM_SCHEMA,
  COLOR_FIELD_CREATION_FORM_SCHEMA,
  validateFieldValue
} from "./validation";
import type {
  TypeInputTypeMap,
  TypeProperties
} from "@spica/ui-kit/dist/custom-hooks/useInputRepresenter";

import {
  BaseFields,
  BasicConfig,
  DefaultInputs,
  MinimalConfig,
  MinimalInnerFieldConfig,
  OnlyRequiredConfig,
  PresetPanel,
  PrimaryAndIndexConfig,
  SelectPresetPanel,
  RelationFieldConfig,
  SpecializedInputs,
  TranslatableConfig,
  TranslatableMinimalConfig,
  ValidationInputs
} from "./creation-form-schemas";
import type {
  RelationState,
  TypeGetMoreOptionsMap,
  TypeGetOptionsMap,
  TypeSearchOptionsMap
} from "src/hooks/useRelationInputHandlers";
import styles from "./field-styles.module.scss";
import { idOf } from "../../utils/recordKey";
import { relationValueId } from "../relationTarget";
import { dateSaveReadyValue, definedDefault } from "./saveValues";
export function isFieldKind(value: string): value is FieldKind {
  return (Object.values(FieldKind) as string[]).includes(value);
}

function buildBaseProperty(values: FieldFormState): Property {
  const {fieldValues, configurationValues, securityValues, type} = values;
  return {
    type,
    title: fieldValues.title,
    description: fieldValues.description || undefined,
    acl: buildAclExpression(securityValues),
    options: {
      translate: configurationValues.translate || undefined
    }
  } as Property;
}

export function requiredInnerFieldNames(innerFields?: FieldFormState["innerFields"]): string[] | undefined {
  const names = (innerFields ?? [])
    .filter(inner => inner.configurationValues?.requiredField)
    .map(inner => inner.fieldValues.title);
  return names.length ? names : undefined;
}

export function buildInnerProperties(
  innerFields?: FieldFormState["innerFields"]
): Record<string, Property> | undefined {
  if (!Array.isArray(innerFields)) return undefined;
  return innerFields.reduce<Record<string, Property>>((acc, inner) => {
    const innerDef = FIELD_REGISTRY[inner.type as FieldKind];
    if (!innerDef?.buildCreationFormApiProperty) {
      throw new Error(`Cannot build property for field type ${inner?.type}`);
    }
    acc[inner.fieldValues.title] = innerDef.buildCreationFormApiProperty(inner);
    return acc;
  }, {});
}

export function withoutUndefined<T extends Record<string, any>>(value: T): T {
  return Object.fromEntries(
    Object.entries(value).filter(([, v]) => v !== undefined)
  ) as T;
}

function bucketOptions(buckets?: BucketType[]) {
  const titleCounts = new Map<string, number>();
  for (const bucket of buckets ?? []) {
    titleCounts.set(bucket.title, (titleCounts.get(bucket.title) ?? 0) + 1);
  }
  return (buckets ?? []).map(bucket => {
    const id = idOf(bucket)!;
    const isDuplicate = (titleCounts.get(bucket.title) ?? 0) > 1;
    return {label: isDuplicate ? `${bucket.title} (${id})` : bucket.title, value: id};
  });
}

export function isRichTextEmpty(value: unknown): boolean {
  if (typeof value !== "string") return true;
  if (/<(img|video|iframe|hr)\b/i.test(value)) return false;
  return value.replace(/<[^>]*>/g, "").replace(/&nbsp;|\u00a0/g, "").trim() === "";
}

function isValidDate(dateObject: Date) {
  return dateObject instanceof Date && !isNaN(dateObject.getTime());
}

const STRING_DEFINITION: FieldDefinition = {
  kind: FieldKind.String,
  display: {label: "String", icon: "fieldText"},
  creationFormDefaultValues: freezeFormDefaults({
    ...BASE_FORM_DEFAULTS,
    configurationValues: Object.fromEntries(
      Object.keys(TranslatableConfig).map(key => [key, false])
    ),
    defaultValue: "",
    type: FieldKind.String
  }),
  getDefaultValue: property => property.default || "",
  getDisplayValue: value => (typeof value === "string" ? value : ""),
  getSaveReadyValue: value => (typeof value === "string" ? value : ""),
  validateCreationForm: form => runYupValidation(STRING_FIELD_CREATION_FORM_SCHEMA, form),
  validateValue: (value, properties) => validateFieldValue(value, FieldKind.String, properties),
  buildCreationFormProperties: isInnerField => ({
    fieldValues: BaseFields,
    defaultValue: DefaultInputs.defaultString,
    configurationValues: isInnerField ? MinimalConfig : TranslatableConfig
  }),
  buildValueProperty: property =>
    ({
      ...property,
      type: FieldKind.String,
      id: crypto.randomUUID()
    }) as TypeProperty,
  applyPresetLogic: (form, oldValues) => applyPresetLogic(FieldKind.String, form, oldValues),
  buildCreationFormApiProperty: form => {
    const base = buildBaseProperty(form);
    const defaultValue = form.defaultValue?.default || form.defaultValue || "";
    return {
      ...base,
      default: typeof defaultValue === "string" && defaultValue.length ? defaultValue : undefined
    };
  },
  capabilities: {
    enumerable: true,
    pattern: true,
    hasDefaultValue: true,
    translatable: true,
    primaryEligible: true,
    uniqueEligible: true,
    indexable: true
  }
};

const NUMBER_DEFINITION: FieldDefinition = {
  kind: FieldKind.Number,
  display: {label: "Number", icon: "fieldNumber"},
  creationFormDefaultValues: freezeFormDefaults({
    ...BASE_FORM_DEFAULTS,
    configurationValues: Object.fromEntries(Object.keys(BasicConfig).map(key => [key, false])),
    defaultValue: undefined,
    fieldValues: {
      ...BASE_FORM_DEFAULTS.fieldValues,
      makeEnumerated: false,
      enumeratedValues: [],
      minimum: undefined,
      maximum: undefined
    },
    type: FieldKind.Number
  }),
  getDefaultValue: property => (property.enum ? property.default || "" : (property.default ?? "")),
  getDisplayValue: value => value ?? undefined,
  getSaveReadyValue: value => (typeof value === "number" ? value : undefined),
  validateCreationForm: form => runYupValidation(NUMBER_FIELD_CREATION_FORM_SCHEMA, form),
  validateValue: (value, properties, required) =>
    validateFieldValue(value, FieldKind.Number, properties, required),
  buildCreationFormProperties: isInnerField => ({
    fieldValues: {
      ...BaseFields,
      minimum: ValidationInputs.minNumber,
      maximum: ValidationInputs.maxNumber,
      makeEnumerated: SpecializedInputs.makeEnumerated,
      enumeratedValues: {
        ...SpecializedInputs.enumeratedValues,
        valueType: "number",
        renderCondition: {field: "makeEnumerated", equals: true}
      }
    },
    defaultValue: DefaultInputs.defaultNumber,
    configurationValues: isInnerField ? MinimalConfig : BasicConfig
  }),
  buildValueProperty: property =>
    ({
      ...property,
      type: FieldKind.Number as keyof TypeInputTypeMap,
      id: crypto.randomUUID()
    }) as TypeProperty,
  buildCreationFormApiProperty: form => {
    const base = buildBaseProperty(form);
    const fv = form.fieldValues;
    return {
      ...base,
      default: definedDefault(form.defaultValue),
      minimum: fv.minimum,
      maximum: fv.maximum,
      enum:
        Array.isArray(fv.enumeratedValues) && fv.enumeratedValues.length
          ? fv.enumeratedValues
          : undefined
    };
  },
  capabilities: {
    enumerable: true,
    numericConstraints: true,
    pattern: true,
    hasDefaultValue: true,
    primaryEligible: true,
    uniqueEligible: true,
    indexable: true
  }
};

const BOOLEAN_DEFINITION: FieldDefinition = {
  kind: FieldKind.Boolean,
  display: {label: "Boolean", icon: "fieldBoolean"},
  creationFormDefaultValues: freezeFormDefaults({
    ...BASE_FORM_DEFAULTS,
    configurationValues: Object.fromEntries(
      Object.keys(PrimaryAndIndexConfig).map(key => [key, false])
    ),
    defaultValue: false,
    type: FieldKind.Boolean
  }),
  getDefaultValue: property => (typeof property.default === "boolean" ? property.default : false),
  getDisplayValue: value => value === true,
  getSaveReadyValue: value => (typeof value === "boolean" ? value : undefined),
  validateCreationForm: form => runYupValidation(BOOLEAN_FIELD_CREATION_FORM_SCHEMA, form),
  validateValue: (value, properties, required) =>
    validateFieldValue(value, FieldKind.Boolean, properties, required),
  buildCreationFormProperties: isInnerField => ({
    fieldValues: BaseFields,
    defaultValue: DefaultInputs.defaultBoolean,
    configurationValues: isInnerField ? MinimalInnerFieldConfig : PrimaryAndIndexConfig
  }),
  buildValueProperty: property =>
    ({
      ...property,
      type: FieldKind.Boolean as keyof TypeInputTypeMap,
      id: crypto.randomUUID()
    }) as TypeProperty,
  buildCreationFormApiProperty: form => {
    const base = buildBaseProperty(form);
    return {
      ...base,
      default: form.defaultValue === true
    };
  },
  capabilities: {hasDefaultValue: true, primaryEligible: true, indexable: true}
};

const DATE_DEFINITION: FieldDefinition = {
  kind: FieldKind.Date,
  display: {label: "Date", icon: "fieldDate"},
  creationFormDefaultValues: freezeFormDefaults({
    ...BASE_FORM_DEFAULTS,
    configurationValues: Object.fromEntries(Object.keys(MinimalConfig).map(key => [key, false])),
    defaultValue: undefined,
    type: FieldKind.Date
  }),
  getDefaultValue: () => null,
  getDisplayValue: value => {
    if (value === null || value === undefined || value === "") return null;
    const date = new Date(value);
    return isValidDate(date) ? date : null;
  },
  getSaveReadyValue: (value, properties) => {
    if (properties?.default === ":updated_at") return new Date();
    // An empty or cleared date is omitted rather than sent as null; `new Date(null)` is the epoch.
    return dateSaveReadyValue(value);
  },
  validateCreationForm: form => runYupValidation(DATE_FIELD_CREATION_FORM_SCHEMA, form),
  validateValue: (value, properties, required) =>
    validateFieldValue(value, FieldKind.Date, properties, required),
  buildCreationFormProperties: () => ({
    fieldValues: BaseFields,
    defaultValue: DefaultInputs.defaultDate as unknown as TypeProperties[keyof TypeProperties],
    configurationValues: MinimalConfig
  }),
  buildValueProperty: property =>
    ({
      ...property,
      type: FieldKind.Date,
      id: crypto.randomUUID()
    }) as TypeProperty,
  buildCreationFormApiProperty: form => {
    const base = buildBaseProperty(form);
    return {
      ...base,
      default: form?.defaultValue?.length ? form.defaultValue : undefined
    };
  },
  capabilities: {hasDefaultValue: true, indexable: true}
};

const TEXTAREA_DEFINITION: FieldDefinition = {
  kind: FieldKind.Textarea,
  display: {label: "Textarea", icon: "fieldTextarea"},
  creationFormDefaultValues: freezeFormDefaults({
    ...BASE_FORM_DEFAULTS,
    configurationValues: Object.fromEntries(
      Object.keys(TranslatableConfig).map(key => [key, false])
    ),
    type: FieldKind.Textarea
  }),
  getDefaultValue: property => property.default || "",
  getDisplayValue: value => value || "",
  getSaveReadyValue: value => value || "",
  validateCreationForm: form => runYupValidation(TEXTAREA_FIELD_CREATION_FORM_SCHEMA, form),
  validateValue: (value, properties, required) =>
    validateFieldValue(value, FieldKind.Textarea, properties, required),
  buildCreationFormProperties: isInnerField => ({
    fieldValues: BaseFields,
    configurationValues: isInnerField ? MinimalConfig : TranslatableConfig
  }),
  buildValueProperty: property =>
    ({
      ...property,
      type: FieldKind.Textarea,
      id: crypto.randomUUID()
    }) as TypeProperty,
  buildCreationFormApiProperty: buildBaseProperty,
  capabilities: {translatable: true, indexable: true}
};

const MULTISELECT_DEFINITION: FieldDefinition = {
  kind: FieldKind.Multiselect,
  display: {label: "Select", icon: "fieldSelect"},
  creationFormDefaultValues: freezeFormDefaults({
    ...BASE_FORM_DEFAULTS,
    fieldValues: {
      ...BASE_FORM_DEFAULTS.fieldValues,
      chip: []
    },
    presetValues: {...BASE_FORM_DEFAULTS.presetValues, makeEnumerated: true},
    configurationValues: Object.fromEntries(Object.keys(MinimalConfig).map(key => [key, false])),
    multipleSelectionTab: {
      multiple: false,
      multipleSelectionType: "string",
      maxItems: undefined
    },
    type: FieldKind.Multiselect
  }),
  getDefaultValue: property => (Array.isArray(property.default) ? property.default : []),
  getDisplayValue: value => (Array.isArray(value) ? value : []),
  getSaveReadyValue: value => (Array.isArray(value) ? value : []),
  validateCreationForm: form => runYupValidation(MULTISELECT_FIELD_CREATION_FORM_SCHEMA, form),
  validateValue: (value, properties, required) =>
    validateFieldValue(value, FieldKind.Multiselect, properties, required),
  buildCreationFormProperties: () => ({
    fieldValues: BaseFields,
    configurationValues: MinimalConfig,
    presetValues: SelectPresetPanel,
    multipleSelectionTab: {
      multiple: SpecializedInputs.multipleSelection,
      multipleSelectionType: SpecializedInputs.multipleSelectionType,
      maxItems: {...ValidationInputs.maxItems, renderCondition: {field: "multiple", equals: true}}
    }
  }),
  buildValueProperty: property =>
    ({
      ...property,
      type: FieldKind.Multiselect,
      id: crypto.randomUUID()
    }) as TypeProperty,
  buildCreationFormApiProperty: form => {
    const base = buildBaseProperty(form);
    const fv = form.fieldValues;
    const pv = form.presetValues;
    const tab = form.multipleSelectionTab ?? {};
    const itemType = tab.multipleSelectionType === "number" ? "number" : "string";
    const rawValues: (string | number)[] =
      Array.isArray(pv?.enumeratedValues) && pv.enumeratedValues.length
        ? pv.enumeratedValues
        : Array.isArray(fv.chip)
          ? fv.chip
          : [];
    const enumValues =
      itemType === "number"
        ? rawValues.map(v => Number(v)).filter(v => !Number.isNaN(v))
        : rawValues.map(v => String(v));
    const options = enumValues.length ? enumValues : undefined;

    if (!tab.multiple) {
      return withoutUndefined({...base, type: itemType, enum: options} as Property);
    }
    return withoutUndefined({
      ...base,
      items: {type: itemType, enum: options},
      maxItems: typeof tab.maxItems === "number" ? tab.maxItems : undefined
    } as Property);
  },
  applyPresetLogic: (form, oldValues) => applyPresetLogic(FieldKind.String, form, oldValues),
  applySelectionTypeLogic: (form, properties) => {
    const isNumber = form.multipleSelectionTab?.multipleSelectionType === "number";
    const coerce = (values: unknown) =>
      Array.isArray(values)
        ? isNumber
          ? values.map(v => Number(v)).filter(v => !Number.isNaN(v))
          : values.map(v => String(v))
        : [];
    const updatedForm = {
      ...form,
      fieldValues: {...form.fieldValues, chip: coerce(form.fieldValues.chip)},
      presetValues: {
        ...form.presetValues,
        enumeratedValues: coerce(form.presetValues?.enumeratedValues)
      }
    };
    return {updatedForm, updatedFieldProperties: properties};
  },
  capabilities: {enumerable: true, indexable: true}
};

const RELATION_DEFINITION: FieldDefinition = {
  kind: FieldKind.Relation,
  display: {label: "Relation", icon: "fieldRelation"},
  creationFormDefaultValues: freezeFormDefaults({
    ...BASE_FORM_DEFAULTS,
    fieldValues: {
      ...BASE_FORM_DEFAULTS.fieldValues,
      bucket: "",
      relationType: "",
      dependent: false
    },
    configurationValues: Object.fromEntries(
      Object.keys(RelationFieldConfig).map(key => [key, false])
    ),
    type: FieldKind.Relation
  }),
  getDefaultValue: property =>
    property.default || (property.relationType === "onetomany" ? [] : undefined),
  getDisplayValue: (value, property) => {
    const isOneToMany = property?.relationType === "onetomany";
    if (value == null || value === "") return isOneToMany ? [] : null;
    const primaryKey = property?.relationState?.primaryKey;

    const rawFormatted = property?.relationState?.initialFormattedValues;
    // initialFormattedValues is a single object for onetoone and an array for
    // onetomany; normalize to an array so `.find` never runs on a non-array.
    const formattedList = Array.isArray(rawFormatted)
      ? rawFormatted
      : rawFormatted
        ? [rawFormatted]
        : [];
    const relatedKeyField = property?.relationState?.keyField;
    const getValue = (v: any) => relationValueId(v, relatedKeyField) ?? v;
    const getLabel = (v: any) =>
      v?.[primaryKey] ??
      v?.label ??
      formattedList.find(
        (i: {value: string}) =>
          i.value === v?.value ||
          i.value === relationValueId(v, relatedKeyField) ||
          (typeof v === "string" && i.value === v)
      )?.label ??
      (!Array.isArray(rawFormatted) ? (rawFormatted as any)?.label : undefined);

    if (isOneToMany) {
      const list = Array.isArray(value) ? value : [value];
      return list.map(i => ({value: getValue(i), label: getLabel(i) || getValue(i)}));
    }

    return {
      value: getValue(value),
      label: getLabel(value) || getValue(value)
    };
  },
  getSaveReadyValue: (value, property) => {
    const displayValue = RELATION_DEFINITION.getDisplayValue(value, property);
    if (property?.relationType !== "onetomany") return displayValue?.value;
    const payload = Array.isArray(displayValue)
      ? displayValue.map(i => i.value)
      : displayValue?.value
        ? [displayValue?.value]
        : [];
    return payload;
  },
  validateCreationForm: form => runYupValidation(RELATION_FIELD_CREATION_FORM_SCHEMA, form),
  validateValue: (value, properties, required) =>
    validateFieldValue(value, FieldKind.Relation, properties, required),
  buildValueProperty: (property, relationProps) =>
    ({
      ...property,
      type: FieldKind.Relation,
      className: styles.relationInput,
      ...relationProps,
      id: crypto.randomUUID()
    }) as TypeProperty,
  buildCreationFormProperties: (_, buckets?: BucketType[]) =>
    ({
      fieldValues: {
        ...BaseFields,
        bucket: {
          ...SpecializedInputs.bucket,
          enum: bucketOptions(buckets)
        },
        relationType: SpecializedInputs.relationType
      },
      configurationValues: RelationFieldConfig
    }) as unknown as FieldCreationFormProperties,
  buildCreationFormApiProperty: form => {
    const base = buildBaseProperty(form);
    const fv = form.fieldValues;
    return {
      ...base,
      relationType: fv.relationType,
      bucketId: fv.bucket,
      dependent: fv.dependent || undefined
    };
  },
  capabilities: {indexable: true}
};

const LOCATION_DEFINITION: FieldDefinition = {
  kind: FieldKind.Location,
  display: {label: "Location", icon: "fieldLocation"},
  creationFormDefaultValues: freezeFormDefaults({
    ...BASE_FORM_DEFAULTS,
    configurationValues: Object.fromEntries(
      Object.keys(OnlyRequiredConfig).map(key => [key, false])
    ),
    type: FieldKind.Location
  }),
  getDefaultValue: property => toGeoPoint(property.default),
  getDisplayValue: value => toGeoPoint(value) ?? null,
  getSaveReadyValue: value => toGeoPoint(value),
  validateCreationForm: form => runYupValidation(LOCATION_FIELD_CREATION_FORM_SCHEMA, form),
  validateValue: (value, properties, required) =>
    validateFieldValue(value, FieldKind.Location, properties, required),
  buildCreationFormProperties: () => ({
    fieldValues: BaseFields,
    configurationValues: OnlyRequiredConfig
  }),
  buildValueProperty: property =>
    ({
      ...property,
      type: FieldKind.Location,
      id: crypto.randomUUID()
    }) as TypeProperty,
  buildCreationFormApiProperty: buildBaseProperty,
  capabilities: {indexable: true}
};

function formatArrayFieldValues(
  value: any,
  property: any,
  method: "getDisplayValue" | "getSaveReadyValue"
): Record<string, any> {
  if (!Array.isArray(value)) return [];
  const type = property?.items?.type || "string";
  const field = FIELD_REGISTRY[type as FieldKind];
  return value.map(item => (field ? field[method](item, property?.items) : item));
}

function mapObjectChildren(
  value: any,
  property: any,
  method: "getDisplayValue" | "getSaveReadyValue"
): Record<string, any> {
  const result: Record<string, any> = {};
  const children = (property?.properties ?? {}) as Record<string, Property>;
  for (const [key, child] of Object.entries(children)) {
    const field = FIELD_REGISTRY[child?.type as FieldKind];
    result[key] = field ? field[method](value?.[key], child) : value?.[key];
  }
  return result;
}

const ARRAY_DEFINITION: FieldDefinition = {
  kind: FieldKind.Array,
  display: {label: "Array", icon: "fieldArray"},
  creationFormDefaultValues: freezeFormDefaults({
    ...BASE_FORM_DEFAULTS,
    fieldValues: {
      ...BASE_FORM_DEFAULTS.fieldValues,
      arrayItemTitle: "",
      arrayItemDescription: "",
      arrayType: "",
      chip: [],
      enumeratedValues: [],
      makeEnumerated: false,
      definePattern: false,
      regularExpression: "",
      uniqueItems: false,
      defaultString: "",
      multipleSelectionType: ""
    },
    configurationValues: Object.fromEntries(
      Object.keys(TranslatableMinimalConfig).map(key => [key, false])
    ),
    type: FieldKind.Array
  }),
  getDefaultValue: property => property.default || [],
  getDisplayValue: (value, property) => formatArrayFieldValues(value, property, "getDisplayValue"),
  getSaveReadyValue: (value, property) =>
    formatArrayFieldValues(value, property, "getSaveReadyValue"),
  validateCreationForm: form => runYupValidation(ARRAY_FIELD_CREATION_FORM_SCHEMA, form),
  validateValue: (value, properties, required) =>
    validateFieldValue(value, FieldKind.Array, properties, required),
  buildCreationFormProperties: isInnerField => ({
    fieldValues: {
      ...BaseFields,
      arrayType: SpecializedInputs.arrayType,
      arrayItemTitle: SpecializedInputs.arrayItemTitle,
      arrayItemDescription: SpecializedInputs.arrayItemDescription,
      defaultString: {
        ...DefaultInputs.defaultString,
        renderCondition: {field: "arrayType", equals: "string"}
      },
      defaultBoolean: {
        ...DefaultInputs.defaultBoolean,
        renderCondition: {field: "arrayType", equals: "boolean"}
      },
      defaultNumber: {
        ...DefaultInputs.defaultNumber,
        renderCondition: {field: "arrayType", equals: "number"}
      },
      minNumber: {
        ...ValidationInputs.minNumber,
        renderCondition: {field: "arrayType", equals: "number"}
      },
      maxNumber: {
        ...ValidationInputs.maxNumber,
        renderCondition: {field: "arrayType", equals: "number"}
      },
      makeEnumerated: {
        ...SpecializedInputs.makeEnumerated,
        renderCondition: {field: "arrayType", equals: ["number", "string"]}
      },
      enumeratedValues: {
        ...SpecializedInputs.enumeratedValues,
        valueType: "number",
        renderCondition: {field: "makeEnumerated", equals: true}
      },
      definePattern: {
        ...ValidationInputs.definePattern,
        renderCondition: {field: "arrayType", equals: "string"}
      },
      regularExpression: {
        ...ValidationInputs.regularExpression,
        renderCondition: {field: "definePattern", equals: true}
      },
      uniqueItems: {
        ...SpecializedInputs.uniqueItems,
        renderCondition: {
          field: "arrayType",
          notEquals: ["multiselect", "location", "object", "boolean"]
        }
      },
      multipleSelectionType: {
        ...SpecializedInputs.multipleSelectionType,
        renderCondition: {field: "arrayType", equals: "multiselect"}
      },
      minItems: {
        ...ValidationInputs.minItems,
        renderCondition: {field: "arrayType", notEquals: ["multiselect", "location", "object"]}
      },
      maxItems: {
        ...ValidationInputs.maxItems,
        renderCondition: {field: "arrayType", notEquals: ["location", "object"]}
      },
      chip: {
        ...SpecializedInputs.chip,
        renderCondition: {field: "arrayType", equals: "multiselect"}
      }
    },
    presetValues: {
      definePattern: PresetPanel.definePattern,
      regularExpression: PresetPanel.regularExpression,
      enumeratedValues: PresetPanel.enumeratedValues
    },
    configurationValues: isInnerField ? MinimalConfig : TranslatableMinimalConfig
  }),
  buildValueProperty: (property, relationHandlers) =>
    ({
      ...property,
      type: FieldKind.Array,
      title: property.title,
      items:
        property.items.type === "object"
          ? {
              ...property.items,
              ...OBJECT_DEFINITION.buildValueProperty(property.items, relationHandlers)
            }
          : property.items.type === "relation"
            ? {
                ...property.items,
                ...RELATION_DEFINITION.buildValueProperty(property.items, relationHandlers)
              }
            : property.items,
      id: crypto.randomUUID(),
      className: styles.arrayInput,
    }) as TypeProperty,
  buildCreationFormApiProperty: form => {
    const base = buildBaseProperty(form);
    const fv = form.fieldValues;
    const pv = form.presetValues || {};

    const item: Property = {
      type: fv.arrayType,
      title: fv.arrayItemTitle,
      description: fv.arrayItemDescription?.length ? fv.arrayItemDescription : undefined,
      default: definedDefault(form.defaultValue)
    };

    const isStringItem = fv.arrayType === "string";
    const isNumberItem = fv.arrayType === "number";
    if ((isStringItem || isNumberItem) && pv.enumeratedValues?.length) item.enum = pv.enumeratedValues;
    if (isStringItem && pv.regularExpression?.length) item.pattern = pv.regularExpression;
    if (isNumberItem && fv.maxNumber != null) item.maximum = fv.maxNumber;
    if (isNumberItem && fv.minNumber != null) item.minimum = fv.minNumber;

    if (fv.arrayType === "multiselect") {
      item.items = {
        type: fv.multipleSelectionType,
        enum: Array.isArray(fv.chip) && fv.chip.length ? fv.chip : undefined
      };
      item.maxItems = fv.maxItems;
    }

    if (fv.arrayType === "object") {
      item.properties = buildInnerProperties(form.innerFields) ?? {};
      const requiredItems = requiredInnerFieldNames(form.innerFields);
      if (requiredItems) item.required = requiredItems;
    }

    return withoutUndefined({
      ...base,
      maxItems: fv.arrayType === "multiselect" ? undefined : (fv.maxItems ?? undefined),
      minItems: fv.minItems ?? undefined,
      uniqueItems: fv.uniqueItems || undefined,
      items: withoutUndefined(item)
    });
  },
  requiresInnerFields: form => form.fieldValues?.arrayType === "object",
  applyPresetLogic: (form, oldValues) =>
    form.fieldValues.arrayType === "string"
      ? applyPresetLogic(FieldKind.String, form, oldValues)
      : form,
  capabilities: {supportsInnerFields: true}
};

const OBJECT_DEFINITION: FieldDefinition = {
  kind: FieldKind.Object,
  display: {label: "Object", icon: "fieldObject"},
  creationFormDefaultValues: freezeFormDefaults({
    ...BASE_FORM_DEFAULTS,
    configurationValues: Object.fromEntries(
      Object.keys(TranslatableMinimalConfig).map(key => [key, false])
    ),
    type: FieldKind.Object
  }),
  getDefaultValue: property => property.default || {},
  getDisplayValue: (value, property) => mapObjectChildren(value, property, "getDisplayValue"),
  getSaveReadyValue: (value, property) => mapObjectChildren(value, property, "getSaveReadyValue"),
  validateCreationForm: form => runYupValidation(OBJECT_FIELD_CREATION_FORM_SCHEMA, form),
  validateValue: (value, properties, required) =>
    validateFieldValue(value, FieldKind.Object, properties, required),
  buildCreationFormProperties: isInnerField => ({
    fieldValues: BaseFields,
    configurationValues: isInnerField ? MinimalConfig : TranslatableMinimalConfig
  }),
  buildValueProperty: (rawProperty, relationHandlers) => {
    if (!rawProperty) {
      return {
        type: FieldKind.Object,
        properties: {},
        id: crypto.randomUUID(),
        className: styles.objectInput
      } as TypeProperty;
    }

    const {
      getOptionsMap = {},
      loadMoreOptionsMap = {},
      searchOptionsMap = {},
      relationStates = {}
    } = (relationHandlers || {}) as ObjectInputRelationHandlers;

    const sourceProperties = rawProperty?.properties || {};
    const builtProperties = Object.fromEntries(
      Object.entries(sourceProperties as {[key: string]: Property}).map(([propKey, property]) => {
        const bucketId = property?.bucketId;

        let builtChild;
        switch (property.type) {
          case "object": {
            builtChild = OBJECT_DEFINITION.buildValueProperty(property, relationHandlers);
            break;
          }
          case "array": {
            builtChild = ARRAY_DEFINITION.buildValueProperty(property, relationHandlers);
            break;
          }
          case "relation": {
            const relationHandlerBundle = {
              getOptions: (getOptionsMap as TypeGetOptionsMap)?.[bucketId],
              loadMoreOptions: (loadMoreOptionsMap as TypeGetMoreOptionsMap)?.[bucketId],
              searchOptions: (searchOptionsMap as TypeSearchOptionsMap)?.[bucketId],
              relationState: (relationStates as Record<string, RelationState | undefined>)?.[
                bucketId
              ]
            };
            builtChild = RELATION_DEFINITION.buildValueProperty(
              property,
              relationHandlerBundle as RelationInputRelationHandlers | ObjectInputRelationHandlers
            );
            break;
          }
          default: {
            const field = FIELD_REGISTRY[property.type as FieldKind];
            builtChild = field?.buildValueProperty(property);
            break;
          }
        }

        return [propKey, builtChild];
      })
    );

    const result = {
      ...(rawProperty as Property),
      type: FieldKind.Object,
      properties: builtProperties,
      id: crypto.randomUUID(),
      className: styles.objectInput
    } as TypeProperty;

    return result;
  },
  buildCreationFormApiProperty: form =>
    withoutUndefined({
      ...buildBaseProperty(form),
      properties: buildInnerProperties(form.innerFields) ?? {},
      required: requiredInnerFieldNames(form.innerFields)
    } as Property),
  requiresInnerFields: _ => true,
  capabilities: {supportsInnerFields: true}
};

const FILE_DEFINITION: FieldDefinition = {
  kind: FieldKind.File,
  display: {label: "File", icon: "fieldFile"},
  creationFormDefaultValues: freezeFormDefaults({
    ...BASE_FORM_DEFAULTS,
    configurationValues: Object.fromEntries(
      Object.keys(TranslatableMinimalConfig).map(key => [key, false])
    ),
    type: FieldKind.File
  }),
  getDefaultValue: property => property.default ?? null,
  getDisplayValue: value => (typeof value === "string" && value ? value : null),
  getSaveReadyValue: value => (typeof value === "string" && value ? value : undefined),
  validateCreationForm: form => runYupValidation(FILE_FIELD_CREATION_FORM_SCHEMA, form),
  validateValue: (value, properties, required) =>
    validateFieldValue(value, FieldKind.File, properties, required),
  buildCreationFormProperties: isInnerField => ({
    fieldValues: BaseFields,
    configurationValues: isInnerField ? MinimalConfig : TranslatableMinimalConfig
  }),
  buildValueProperty: property =>
    ({
      ...property,
      type: FieldKind.File,
      id: crypto.randomUUID()
    }) as TypeProperty,
  buildCreationFormApiProperty: buildBaseProperty,
  capabilities: {}
};

const RICHTEXT_DEFINITION: FieldDefinition = {
  kind: FieldKind.Richtext,
  display: {label: "Richtext", icon: "fieldRichtext"},
  creationFormDefaultValues: freezeFormDefaults({
    ...BASE_FORM_DEFAULTS,
    configurationValues: Object.fromEntries(
      Object.keys(TranslatableMinimalConfig).map(key => [key, false])
    ),
    type: FieldKind.Richtext
  }),
  getDefaultValue: property => property.default || "",
  getDisplayValue: value => value || "",
  getSaveReadyValue: value => (isRichTextEmpty(value) ? "" : value),
  validateCreationForm: form => runYupValidation(RICHTEXT_FIELD_CREATION_FORM_SCHEMA, form),
  validateValue: (value, properties, required) =>
    validateFieldValue(value, FieldKind.Richtext, properties, required),
  buildCreationFormProperties: isInnerField => ({
    fieldValues: BaseFields,
    configurationValues: isInnerField ? MinimalConfig : TranslatableMinimalConfig
  }),
  buildValueProperty: property =>
    ({
      ...property,
      type: FieldKind.Richtext,
      id: crypto.randomUUID(),
      placeholder: "Enter your text here"
    }) as TypeProperty,
  buildCreationFormApiProperty: buildBaseProperty,
  capabilities: {translatable: true}
};

const JSON_DEFINITION: FieldDefinition = {
  kind: FieldKind.Json,
  display: {label: "JSON", icon: "fieldObject"},
  creationFormDefaultValues: freezeFormDefaults({
    ...BASE_FORM_DEFAULTS,
    configurationValues: Object.fromEntries(
      Object.keys(OnlyRequiredConfig).map(key => [key, false])
    ),
    type: FieldKind.Json
  }),
  getDefaultValue: property => property.default,
  getDisplayValue: value => {
    try {
      return JSON.parse(value);
    } catch (e) {
      return null;
    }
  },
  // JsonFieldInput already writes a parsed object/array/primitive into form state;
  // re-stringifying here would send a string and the API rejects it (must be object).
  // An empty editor yields null — omit it so an empty JSON field is not submitted.
  getSaveReadyValue: value => (value === undefined || value === null || value === "" ? undefined : value),
  validateCreationForm: form => runYupValidation(JSON_FIELD_CREATION_FORM_SCHEMA, form),
  validateValue: (value, properties, required) =>
    validateFieldValue(value, FieldKind.Json, properties, required),
  buildCreationFormProperties: () => ({
    fieldValues: BaseFields,
    configurationValues: OnlyRequiredConfig
  }),
  buildValueProperty: property =>
    ({
      ...property,
      type: FieldKind.Json,
      id: crypto.randomUUID()
    }) as TypeProperty,
  buildCreationFormApiProperty: buildBaseProperty,
  capabilities: {indexable: true}
};

const COLOR_DEFINITION: FieldDefinition = {
  kind: FieldKind.Color,
  display: {label: "Color", icon: "fieldColor"},
  creationFormDefaultValues: freezeFormDefaults({
    ...BASE_FORM_DEFAULTS,
    configurationValues: Object.fromEntries(Object.keys(MinimalConfig).map(key => [key, false])),
    type: FieldKind.Color
  }),
  getDefaultValue: property => (typeof property.default === "string" && property.default ? property.default : null),
  getDisplayValue: value => (typeof value === "string" && value ? value : null),
  getSaveReadyValue: value => (typeof value === "string" && value ? value : undefined),
  validateCreationForm: form => runYupValidation(COLOR_FIELD_CREATION_FORM_SCHEMA, form),
  validateValue: (value, properties, required) =>
    validateFieldValue(value, FieldKind.Color, properties, required),
  buildCreationFormProperties: () => ({
    fieldValues: BaseFields,
    configurationValues: MinimalConfig
  }),
  buildValueProperty: property =>
    ({
      ...property,
      type: FieldKind.Color as keyof TypeInputTypeMap,
      id: crypto.randomUUID()
    }) as TypeProperty,
  buildCreationFormApiProperty: buildBaseProperty,
  capabilities: {hasDefaultValue: true, indexable: true}
};

export const FIELD_REGISTRY: Partial<Record<FieldKind, FieldDefinition>> = {
  [FieldKind.String]: STRING_DEFINITION,
  [FieldKind.Number]: NUMBER_DEFINITION,
  [FieldKind.Date]: DATE_DEFINITION,
  [FieldKind.Boolean]: BOOLEAN_DEFINITION,
  [FieldKind.Textarea]: TEXTAREA_DEFINITION,
  [FieldKind.Multiselect]: MULTISELECT_DEFINITION,
  [FieldKind.Relation]: RELATION_DEFINITION,
  [FieldKind.Location]: LOCATION_DEFINITION,
  [FieldKind.Array]: ARRAY_DEFINITION,
  [FieldKind.Object]: OBJECT_DEFINITION,
  [FieldKind.File]: FILE_DEFINITION,
  [FieldKind.Richtext]: RICHTEXT_DEFINITION,
  [FieldKind.Color]: COLOR_DEFINITION,
  [FieldKind.Json]: JSON_DEFINITION
};
