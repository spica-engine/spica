import {describe, expect, it} from "@jest/globals";
import {describeApiError, fieldErrorsFromMessage} from "./apiErrors";

describe("describeApiError", () => {
  it("reads the server message from an RTK Query error", () => {
    expect(describeApiError({status: 400, data: {message: ".image must be string"}}, "x")).toBe(
      ".image must be string"
    );
    expect(describeApiError(undefined, "fallback")).toBe("fallback");
  });
});

describe("fieldErrorsFromMessage", () => {
  it("maps a top-level path to its field", () => {
    expect(fieldErrorsFromMessage(".image must be string", ["image"])).toEqual({image: "must be string"});
  });

  it("maps nested and slash paths", () => {
    expect(fieldErrorsFromMessage("/dims/width must be number", ["dims"])).toEqual({
      dims: {width: "must be number"}
    });
  });

  it("stops at an array index and ignores unknown fields", () => {
    expect(
      fieldErrorsFromMessage(".tags[0].label must be string, .other must be number", ["tags"])
    ).toEqual({tags: "must be string"});
  });
});
