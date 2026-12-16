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

describe("select over lists", () => {
  it("should flatten a path through a list", () => {
    const rule = compileExpression(
      "some(document.owners.profile.user, [auth.identifier])",
      "match"
    );
    const document = {owners: [{profile: {user: "u1"}}, {profile: {user: "u2"}}]};
    expect(rule({document, auth: {identifier: "u2"}})).toBe(true);
    expect(rule({document, auth: {identifier: "u3"}})).toBe(false);
  });

  it("should flatten a path through nested lists", () => {
    const rule = compileExpression("some(document.orgs.owners.user, ['u2'])", "match");
    const document = {orgs: [{owners: [{user: "u1"}]}, {owners: [{user: "u2"}]}]};
    expect(rule({document})).toBe(true);
    expect(rule({document: {orgs: [{owners: []}, {}]}})).toBe(false);
  });

  it("should keep list properties such as length", () => {
    const rule = compileExpression("document.owners.length == 2", "match");
    expect(rule({document: {owners: [1, 2]}})).toBe(true);
  });

  it("should not equal a list to a single value", () => {
    const document = {owners: [{user: "u1"}]};
    expect(compileExpression("document.owners.user == 'u1'", "match")({document})).toBe(false);
    expect(compileExpression("document.owners.user != 'u1'", "match")({document})).toBe(true);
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
