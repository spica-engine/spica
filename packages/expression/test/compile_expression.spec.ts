import {compileExpression} from "../src/index";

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
