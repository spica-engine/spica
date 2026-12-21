import {describe, expect, it} from "@jest/globals";
import {findSchemaProblems} from "./schemaCheck";

describe("findSchemaProblems", () => {
  it("rejects required on an array", () => {
    expect(
      findSchemaProblems({type: "array", title: "tags", required: [], items: {type: "object", properties: {}}})
    ).toEqual(['tags: "required" is not allowed on a array field']);
  });

  it("accepts required on array items", () => {
    expect(
      findSchemaProblems({
        type: "array",
        title: "tags",
        items: {type: "object", required: ["label"], properties: {label: {type: "string"}}}
      })
    ).toEqual([]);
  });

  it("finds problems in nested objects", () => {
    expect(
      findSchemaProblems({
        type: "object",
        title: "dims",
        properties: {width: {type: "string", minimum: 1}}
      })
    ).toEqual(['dims.width: "minimum" is not allowed on a string field']);
  });
});
