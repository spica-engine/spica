import {describe, expect, it} from "@jest/globals";
import {BucketEntryService} from "./BucketEntryService";
import {FIELD_REGISTRY} from "../../../../domain/fields/registry";

const properties: Record<string, any> = {
  title: {type: "string", title: "title"},
  active: {type: "boolean", title: "active"},
  price: {type: "number", title: "price"},
  image: {type: "storage", title: "image"},
  color: {type: "color", title: "color"},
  published_at: {type: "date", title: "published_at"},
  place: {type: "location", title: "place"},
  status: {type: "multiselect", title: "status", items: {type: "string", enum: ["a", "b"]}},
  dims: {
    type: "object",
    title: "dims",
    properties: {
      width: {type: "number", title: "width"},
      origin: {type: "object", title: "origin", properties: {x: {type: "number", title: "x"}}}
    }
  },
  tags: {
    type: "array",
    title: "tags",
    items: {type: "object", properties: {label: {type: "string", title: "label"}}}
  }
};

const service = new BucketEntryService(FIELD_REGISTRY, {createEntry: async () => ({})});

describe("BucketEntryTransformer", () => {
  it("leaves untouched optional fields out of a new entry", () => {
    const initial = service.generateInitialValues(properties);
    expect(initial.active).toBe(false);
    expect(service.prepareData(initial, properties, [])).toEqual({active: false});
  });

  it("saves a location as GeoJSON [lng, lat]", () => {
    const prepared = service.prepareData({place: {lat: 41.0082, lng: 28.9784}}, properties, []);
    expect(prepared.place).toEqual({type: "Point", coordinates: [28.9784, 41.0082]});
  });

  it("round-trips a stored location unchanged", () => {
    const stored = {type: "Point", coordinates: [28.9784, 41.0082]};
    const prepared = service.prepareData({place: stored}, properties, []);
    expect(prepared.place).toEqual(stored);
  });

  it("serializes nested objects recursively", () => {
    const prepared = service.prepareData(
      {dims: {width: 640, origin: {x: 3}}, tags: [{label: "x"}, {label: ""}]},
      properties,
      []
    );
    expect(prepared.dims).toEqual({width: 640, origin: {x: 3}});
    expect(prepared.tags).toEqual([{label: "x"}, {}]);
  });

  it("drops empty, null and blank optional values", () => {
    const prepared = service.prepareData(
      {
        title: "",
        image: null,
        color: "",
        published_at: null,
        price: "",
        status: [],
        dims: {width: "", origin: {}}
      },
      properties,
      []
    );
    expect(prepared).toEqual({});
  });

  it("removes cleared values with null in an edit patch", () => {
    const original = {title: "old", image: "abc", dims: {width: 1, origin: {x: 2}}};
    const prepared = service.prepareData({title: "new", image: "", dims: {width: 1}}, properties, []);
    expect(service.toMergePatch(prepared, original, properties)).toEqual({
      title: "new",
      image: null,
      dims: {width: 1, origin: null}
    });
  });

  it("keeps empty arrays and objects the stored entry already had", () => {
    const deep: Record<string, any> = {
      sections: {
        type: "array",
        title: "sections",
        items: {
          type: "object",
          properties: {
            heading: {type: "string", title: "heading"},
            notes: {type: "array", title: "notes", items: {type: "string"}},
            meta: {type: "object", title: "meta", properties: {x: {type: "number", title: "x"}}}
          }
        }
      }
    };
    const original = {sections: [{heading: "A", notes: [], meta: {}}]};
    const edited = {sections: [{heading: "B", notes: [], meta: {}}]};
    expect(service.prepareData(edited, deep, [], original)).toEqual({
      sections: [{heading: "B", notes: [], meta: {}}]
    });
    // A new entry still leaves untouched empty containers out.
    expect(service.prepareData(edited, deep, [])).toEqual({sections: [{heading: "B"}]});
  });

  it("sends dates as ISO strings, including nested ones", () => {
    const nested: Record<string, any> = {
      profile: {type: "object", title: "profile", properties: {born: {type: "date", title: "born"}}}
    };
    const born = new Date("1990-05-17T00:00:00.000Z");
    expect(service.prepareData({profile: {born}}, nested, [])).toEqual({
      profile: {born: "1990-05-17T00:00:00.000Z"}
    });
  });
});

