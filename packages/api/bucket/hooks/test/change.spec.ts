import {hooks} from "@spica-server/bucket-hooks-proto";
import {Change} from "../proto/node/src/change";

describe("Change", () => {
  it("should convert an insert kind", () => {
    const change = new Change(
      new hooks.Change({kind: hooks.Change.Kind.INSERT, bucket: "b", documentKey: "d"})
    );
    expect(change.kind).toEqual("insert");
  });

  it("should convert update and delete kinds", () => {
    expect(new Change(new hooks.Change({kind: hooks.Change.Kind.UPDATE})).kind).toEqual("update");
    expect(new Change(new hooks.Change({kind: hooks.Change.Kind.DELETE})).kind).toEqual("delete");
  });
});
