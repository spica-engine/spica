import {describe, it, expect} from "@jest/globals";
import {
  flattenStatements,
  groupStatements,
  moduleWildcard,
  splitConditionalStatements,
  toggleAllModuleActions
} from "./policyStatements";
import type {PolicyStatement} from "./policyStatements";

describe("conditional statements", () => {
  const plain: PolicyStatement = {
    module: "bucket",
    action: "bucket:index",
    resource: {include: ["*"], exclude: []}
  };
  const office: PolicyStatement = {
    module: "function",
    action: "function:index",
    condition: 'equal(request.ip, "10.0.0.1")'
  };
  const night: PolicyStatement = {
    module: "function",
    action: "function:index",
    condition: 'request.method == "GET"'
  };

  it("separates statements that have a condition from the rest", () => {
    expect(splitConditionalStatements([plain, office, night])).toEqual({
      unconditional: [plain],
      conditional: [office, night]
    });
  });

  it("keeps every conditional statement when the matrix statements are saved", () => {
    const {unconditional, conditional} = splitConditionalStatements([plain, office, night]);
    const saved = [...flattenStatements(groupStatements(unconditional)), ...conditional];

    expect(saved).toEqual([plain, office, night]);
  });

  it("does not add a condition to statements that had none", () => {
    const saved = flattenStatements(groupStatements([{module: "bucket", action: "bucket:show"}]));

    expect(saved[0]).not.toHaveProperty("condition");
  });
});

describe("toggleAllModuleActions", () => {
  const actions = [
    {action: "bucket:index", resource: {include: [], exclude: []}},
    {action: "bucket:create"}
  ];

  it("grants every resource when a module is enabled", () => {
    const result = toggleAllModuleActions({module: "bucket", actions: []}, actions, true);

    expect(result.actions).toEqual([
      {name: "bucket:index", resource: {include: ["*"], exclude: []}},
      {name: "bucket:create"}
    ]);
  });

  it("uses the pair wildcard for policy assignment modules", () => {
    const module = "passport:apikey:policy";
    const result = toggleAllModuleActions(
      {module, actions: []},
      [{action: "passport:apikey:policy:add", resource: {include: [], exclude: []}}],
      true,
      moduleWildcard(module)
    );

    expect(result.actions[0].resource?.include).toEqual(["*/*"]);
  });
});
