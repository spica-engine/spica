import {IndexPredicateError, parseIndexPredicate} from "../src/index-predicate";

describe("index predicate", () => {
  it("should parse comparisons of a property with a literal", () => {
    expect(parseIndexPredicate('document.status == "running"')).toEqual([
      {path: ["status"], operator: "==", value: "running"}
    ]);
    expect(parseIndexPredicate("document.views >= 10")).toEqual([
      {path: ["views"], operator: ">=", value: 10}
    ]);
    expect(parseIndexPredicate("document.active == true")).toEqual([
      {path: ["active"], operator: "==", value: true}
    ]);
  });

  it("should accept bare property names and nested paths", () => {
    expect(parseIndexPredicate('stripe.id != null && document.a.b == "x"')).toEqual([
      {path: ["stripe", "id"], operator: "!=", value: null},
      {path: ["a", "b"], operator: "==", value: "x"}
    ]);
  });

  it("should flatten chained &&", () => {
    const conditions = parseIndexPredicate(
      "document.a == 1 && document.b == 2 && document.c != null"
    );
    expect(conditions.map(condition => condition.path[0])).toEqual(["a", "b", "c"]);
  });

  it.each([
    ["or", 'document.a == "x" || document.b == "y"'],
    ["in", 'document.a in ["x", "y"]'],
    ["negation", '!(document.a == "x")'],
    ["function", "has(document.a)"],
    ["two properties", "document.a == document.b"],
    ["literal first", '"x" == document.a'],
    ["arithmetic", "document.a + 1 == 2"],
    ["!= with a value", 'document.a != "x"'],
    ["== null", "document.a == null"],
    ["a bare literal", "true"]
  ])("should reject %s", (_, expression) => {
    expect(() => parseIndexPredicate(expression)).toThrow(IndexPredicateError);
  });

  it("should reject an expression that does not parse", () => {
    expect(() => parseIndexPredicate("document.a ==")).toThrow(IndexPredicateError);
  });
});
