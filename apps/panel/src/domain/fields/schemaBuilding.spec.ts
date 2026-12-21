import {describe, expect, it} from "@jest/globals";
import Ajv from "ajv";
import {FIELD_REGISTRY} from "./registry";
import {initForm} from ".";
import {addInnerField} from "./inner-fields";
import {propertyToFieldFormState} from "./propertyToFormState";
import {FieldKind, type FieldFormState} from "./types";
import {findSchemaProblems} from "./schemaCheck";

const SPICA_KEYWORDS = ["options", "acl", "relationType", "bucketId", "dependent", "locationType"];

function toJsonSchema(property: any): any {
  const schema = {...property};
  if (schema.properties) {
    schema.properties = Object.fromEntries(
      Object.entries(schema.properties).map(([key, child]) => [key, toJsonSchema(child)])
    );
  }
  if (schema.items) schema.items = toJsonSchema(schema.items);
  switch (schema.type) {
    case "storage":
    case "richtext":
    case "textarea":
    case "color":
      schema.type = "string";
      break;
    case "multiselect":
      schema.type = "array";
      schema.uniqueItems = true;
      break;
    case "date":
      schema.type = "string";
      schema.format = "date-time";
      break;
    case "relation":
      schema.type = "string";
      break;
    case "json":
      schema.type = "object";
      break;
    case "location":
      schema.type = "object";
      schema.required = ["type", "coordinates"];
      schema.properties = {
        type: {type: "string", enum: ["Point"]},
        coordinates: {type: "array", items: {type: "number"}, minItems: 2, maxItems: 2}
      };
      break;
  }
  return schema;
}

function strictAjv() {
  const ajv = new Ajv({strict: true, allowUnionTypes: true, formats: {"date-time": true}});
  for (const keyword of SPICA_KEYWORDS) ajv.addKeyword(keyword);
  return ajv;
}

function compileBucket(properties: Record<string, any>) {
  return strictAjv().compile({
    type: "object",
    properties: Object.fromEntries(
      Object.entries(properties).map(([key, property]) => [key, toJsonSchema(property)])
    )
  });
}

function form(kind: FieldKind, title: string, overrides: Partial<FieldFormState> = {}): FieldFormState {
  const base = initForm(kind);
  return {
    ...base,
    ...overrides,
    fieldValues: {...base.fieldValues, title, ...(overrides.fieldValues ?? {})},
    configurationValues: {...base.configurationValues, ...(overrides.configurationValues ?? {})},
    type: kind
  } as FieldFormState;
}

function build(state: FieldFormState) {
  return FIELD_REGISTRY[state.type]!.buildCreationFormApiProperty(state);
}

describe("array of objects", () => {
  const tags = (() => {
    let parent = form(FieldKind.Array, "tags", {
      fieldValues: {arrayType: "object", arrayItemTitle: "tag"}
    } as any);
    parent = addInnerField(
      parent,
      FieldKind.String,
      form(FieldKind.String, "label", {configurationValues: {requiredField: true}})
    );
    parent = addInnerField(parent, FieldKind.Number, form(FieldKind.Number, "weight"));
    return build(parent) as any;
  })();

  it("puts required on the items object, never on the array", () => {
    expect(tags.required).toBeUndefined();
    expect(tags.items.type).toBe("object");
    expect(tags.items.required).toEqual(["label"]);
    expect(findSchemaProblems(tags)).toEqual([]);
    expect(Object.keys(tags.items.properties)).toEqual(["label", "weight"]);
  });

  it("compiles under ajv strict mode and accepts an entry", () => {
    const validate = compileBucket({tags});
    expect(validate({tags: [{label: "a", weight: 1}]})).toBe(true);
    expect(validate({tags: [{weight: 1}]})).toBe(false);
    expect(validate({})).toBe(true);
  });
});

describe("nested objects", () => {
  it("keeps every inner level when saving three levels deep", () => {
    let origin = form(FieldKind.Object, "origin");
    origin = addInnerField(origin, FieldKind.Number, form(FieldKind.Number, "x"));
    let point = form(FieldKind.Object, "point");
    point = addInnerField(point, FieldKind.Object, origin);
    let dims = form(FieldKind.Object, "dims");
    dims = addInnerField(dims, FieldKind.Number, form(FieldKind.Number, "width"));
    dims = addInnerField(dims, FieldKind.Object, point);

    const built = build(dims) as any;
    expect(built.properties.point.properties.origin.properties.x.type).toBe("number");
    expect(built.required).toBeUndefined();

    const validate = compileBucket({dims: built});
    expect(validate({dims: {width: 1, point: {origin: {x: 2}}}})).toBe(true);
  });

  it("restores nested inner fields when an existing field is edited", () => {
    const property = {
      type: "object",
      title: "dims",
      required: ["width"],
      properties: {
        width: {type: "number", title: "width"},
        origin: {type: "object", title: "origin", properties: {x: {type: "number", title: "x"}}}
      }
    };
    const state = propertyToFieldFormState("dims", property as any, {});
    const width = state.innerFields!.find(f => f.fieldValues.title === "width")!;
    const origin = state.innerFields!.find(f => f.fieldValues.title === "origin")!;
    expect(width.configurationValues.requiredField).toBe(true);
    expect(origin.innerFields?.map(f => f.fieldValues.title)).toEqual(["x"]);

    const rebuilt = build(state) as any;
    expect(rebuilt.required).toEqual(["width"]);
    expect(rebuilt.properties.origin.properties.x.type).toBe("number");
  });
});

describe("boolean", () => {
  it("defaults to false when created", () => {
    const built = build(form(FieldKind.Boolean, "active")) as any;
    expect(built.default).toBe(false);
    expect(() => compileBucket({active: built})).not.toThrow();
  });

  it("never loads an empty-string default", () => {
    const state = propertyToFieldFormState("active", {type: "boolean", default: ""} as any, {});
    expect(state.defaultValue).toBe(false);
    expect(FIELD_REGISTRY[FieldKind.Boolean]!.getDefaultValue({type: "boolean", default: ""} as any)).toBe(
      false
    );
  });
});

describe("select", () => {
  const withOptions = (multiple: boolean) =>
    form(FieldKind.Multiselect, "status", {
      presetValues: {makeEnumerated: true, enumeratedValues: ["draft", "published"]},
      multipleSelectionTab: {multiple, multipleSelectionType: "string", maxItems: 2}
    } as any);

  it("saves a single select as a string enum", () => {
    const built = build(withOptions(false)) as any;
    expect(built).toMatchObject({type: "string", enum: ["draft", "published"]});
    expect(built.items).toBeUndefined();
    const validate = compileBucket({status: built});
    expect(validate({status: "draft"})).toBe(true);
    expect(validate({status: "other"})).toBe(false);
  });

  it("saves a multiple select as multiselect", () => {
    const built = build(withOptions(true)) as any;
    expect(built).toMatchObject({type: "multiselect", items: {type: "string", enum: ["draft", "published"]}, maxItems: 2});
    const validate = compileBucket({status: built});
    expect(validate({status: ["draft"]})).toBe(true);
  });

  it("loads a stored multiselect with multiple selection on", () => {
    const state = propertyToFieldFormState(
      "status",
      {type: "multiselect", items: {type: "string", enum: ["a"]}} as any,
      {}
    );
    expect(state.multipleSelectionTab?.multiple).toBe(true);
  });
});

describe("every field kind", () => {
  it("builds a schema that compiles under ajv strict mode", () => {
    const properties: Record<string, any> = {};
    for (const kind of Object.values(FieldKind)) {
      if (kind === FieldKind.Object || kind === FieldKind.Array || kind === FieldKind.Relation) continue;
      properties[`f_${kind}`] = build(form(kind, `f_${kind}`));
    }
    expect(() => compileBucket(properties)).not.toThrow();
    for (const property of Object.values(properties)) {
      expect(findSchemaProblems(property)).toEqual([]);
    }
  });
});
