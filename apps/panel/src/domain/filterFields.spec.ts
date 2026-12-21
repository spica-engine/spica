import {describe, it, expect} from "@jest/globals";
import {buildFilterFields} from "./filterFields";

describe("buildFilterFields", () => {
  const properties = {
    title: {type: "string", title: "title"},
    status: {type: "string", title: "status", enum: ["draft", "live"]},
    image: {type: "storage", title: "image"},
    place: {type: "location", title: "place"},
    meta: {type: "json", title: "meta"},
    tags: {type: "array", title: "tags", items: {type: "string"}},
    scores: {type: "array", title: "scores", items: {type: "number"}},
    matrix: {type: "array", title: "matrix", items: {type: "array", items: {type: "number"}}},
    dims: {
      type: "object",
      title: "dims",
      properties: {
        width: {type: "number", title: "width"},
        origin: {type: "object", title: "origin", properties: {x: {type: "number", title: "x"}}}
      }
    },
    sections: {
      type: "array",
      title: "sections",
      items: {type: "object", properties: {heading: {type: "string", title: "heading"}}}
    },
    product: {type: "relation", title: "product", bucketId: "b2"}
  };

  const fields = buildFilterFields(properties as any);
  const byKey = new Map(fields.map(field => [field.key, field]));

  it("offers files, locations, JSON and lists of plain values", () => {
    expect(byKey.get("image")?.type).toBe("file");
    expect(byKey.get("place")?.type).toBe("location");
    expect(byKey.get("meta")?.type).toBe("json");
    expect(byKey.get("tags")).toMatchObject({type: "array", itemType: "string"});
    expect(byKey.get("scores")).toMatchObject({type: "array", itemType: "number"});
  });

  it("opens objects and arrays of objects at any depth", () => {
    expect(byKey.get("dims.width")).toMatchObject({type: "number", label: "dims › width", group: "dims"});
    expect(byKey.get("dims.origin.x")).toMatchObject({label: "dims › origin › x", group: "dims › origin"});
    expect(byKey.get("sections.heading")).toMatchObject({type: "string", group: "sections"});
    expect(byKey.has("dims")).toBe(false);
  });

  it("treats a single select as an enum and keeps relation targets", () => {
    expect(byKey.get("status")).toMatchObject({type: "enum"});
    expect(byKey.get("status")?.enumOptions?.map(o => o.value)).toEqual(["draft", "live"]);
    expect(byKey.get("product")).toMatchObject({type: "relation", relationBucketId: "b2"});
  });

  it("skips lists of lists", () => {
    expect(byKey.has("matrix")).toBe(false);
  });
});
