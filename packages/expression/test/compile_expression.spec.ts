import {aggregate, compileExpression} from "../src/index";

describe("compileExpression", () => {
  it("should return a reusable rule", () => {
    const rule = compileExpression(`request.ip == "10.0.0.1"`, "match");

    expect(rule({request: {ip: "10.0.0.1"}})).toBe(true);
    expect(rule({request: {ip: "10.0.0.2"}})).toBe(false);
  });

  it("should evaluate a path that does not exist as false", () => {
    const rule = compileExpression(`principal.attributes.team == "a"`, "match");

    expect(rule({principal: {}})).toBe(false);
  });

  it("should throw on a syntax error", () => {
    expect(() => compileExpression(`request.ip ==`, "match")).toThrow();
  });

  it("should throw on a function called with the wrong number of arguments", () => {
    expect(() => compileExpression(`has(request.ip, "a")`, "match")).toThrow();
  });
});

describe("select chains", () => {
  it("should resolve a chain of more than one hop", () => {
    const rule = compileExpression(
      "document.organization.owner.profile.user == auth.identifier",
      "match"
    );
    const document = {organization: {owner: {profile: {user: "u1"}}}};
    expect(rule({document, auth: {identifier: "u1"}})).toBe(true);
    expect(rule({document, auth: {identifier: "u2"}})).toBe(false);
  });
});

describe("aggregation of select chains", () => {
  const context = {auth: {identifier: "u1"}};

  it("should not prefix intermediate selects with a variable marker", () => {
    expect(aggregate("document.a.b.c == auth.identifier", context, "match")).toEqual({
      $expr: {$eq: ["$a.b.c", "u1"]}
    });
    expect(aggregate("document.a.b.c.d == auth.identifier", context, "match")).toEqual({
      $expr: {$eq: ["$a.b.c.d", "u1"]}
    });
  });

  it("should aggregate some over a path through relations", () => {
    expect(aggregate("some(document.a.b.c, [auth.identifier])", context, "match")).toEqual({
      $or: [{$expr: {$eq: [{$in: ["u1", {$ifNull: ["$a.b.c", []]}]}, true]}}]
    });
  });
});
