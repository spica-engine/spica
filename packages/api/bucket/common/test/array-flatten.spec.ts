import {aggregateWithReplacers} from "@spica-server/expression";
import {createArrayFlattenReplacer} from "@spica-server/bucket-common";

describe("createArrayFlattenReplacer", () => {
  const properties = {
    title: {type: "string"},
    tags: {type: "array", items: {type: "string"}},
    owners: {
      type: "array",
      items: {
        type: "object",
        properties: {
          profile: {type: "object", properties: {user: {type: "string"}}},
          teams: {
            type: "array",
            items: {type: "object", properties: {name: {type: "string"}}}
          }
        }
      }
    }
  };

  const run = (rule: string) =>
    aggregateWithReplacers(rule, {auth: {identifier: "u1"}}, "match", [
      createArrayFlattenReplacer(properties)
    ]);

  const flattened = (path: string) => ({
    $reduce: {
      input: path,
      initialValue: [],
      in: {
        $concatArrays: ["$$value", {$cond: [{$isArray: "$$this"}, "$$this", ["$$this"]]}]
      }
    }
  });

  it("should flatten a path that crosses two lists", () => {
    expect(run("some(document.owners.teams.name, ['a'])")).toEqual({
      $or: [
        {
          $expr: {
            $eq: [{$in: ["a", {$ifNull: [flattened("$owners.teams.name"), []]}]}, true]
          }
        }
      ]
    });
  });

  it("should leave a path that crosses one list as it is", () => {
    expect(run("some(document.owners.profile.user, [auth.identifier])")).toEqual({
      $or: [
        {
          $expr: {
            $eq: [{$in: ["u1", {$ifNull: ["$owners.profile.user", []]}]}, true]
          }
        }
      ]
    });
  });

  it("should leave a path without lists as it is", () => {
    expect(run("document.title == 'x'")).toEqual({$expr: {$eq: ["$title", "x"]}});
  });
});
