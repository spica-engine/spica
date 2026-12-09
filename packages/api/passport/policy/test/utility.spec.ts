import {Policy} from "@spica-server/interface-passport-policy";
import {
  getDuplicatedActionMaps,
  getInvalidConditionMessages,
  createDuplicatedActionsErrorMessage
} from "@spica-server/passport-policy/src/utility";
import {withId} from "@spica-server/data";

const policy: Policy = withId(
  {
    name: "my_policy",
    statement: [
      {
        action: "activity:index",
        module: "activity"
      },
      {
        action: "bucket:create",
        module: "bucket"
      },
      {
        action: "activity:index",
        module: "activity"
      },
      {
        action: "bucket:index",
        module: "bucket",
        resource: "*"
      },
      {
        action: "bucket:create",
        module: "bucket"
      },
      {
        action: "activity:index",
        module: "activity"
      }
    ]
  },
  "test"
);

describe("Utility", () => {
  describe("getDuplicatedActionMaps", () => {
    it("should return duplicated actions with occurrence indexes", () => {
      const duplicatedActionMaps = getDuplicatedActionMaps(policy);

      expect(duplicatedActionMaps).toEqual([
        {
          action: "activity:index",
          indexes: [0, 2, 5]
        },
        {
          action: "bucket:create",
          indexes: [1, 4]
        }
      ]);
    });
  });

  describe("getDuplicatedActionMaps with conditions", () => {
    const statement = (condition?: string) => ({
      action: "bucket:index",
      module: "bucket",
      ...(condition === undefined ? {} : {condition})
    });

    it("should allow the same action with different conditions", () => {
      const policy = {name: "a", statement: [statement("true"), statement("false"), statement()]};

      expect(getDuplicatedActionMaps(policy)).toEqual([]);
    });

    it("should report the same action with the same condition", () => {
      const policy = {
        name: "a",
        statement: [statement("true"), statement("false"), statement("true")]
      };

      expect(getDuplicatedActionMaps(policy)).toEqual([{action: "bucket:index", indexes: [0, 2]}]);
    });
  });

  describe("getInvalidConditionMessages", () => {
    const policyWith = (...conditions: (string | undefined)[]) => ({
      name: "a",
      statement: conditions.map(condition => ({
        action: "bucket:index",
        module: "bucket",
        condition
      }))
    });

    it("should return nothing for valid and missing conditions", () => {
      expect(getInvalidConditionMessages(policyWith(`request.method == "GET"`, undefined))).toEqual(
        []
      );
    });

    it("should name the statement of an invalid condition", () => {
      const messages = getInvalidConditionMessages(policyWith(undefined, `request.method ==`));

      expect(messages).toHaveLength(1);
      expect(messages[0]).toMatch(/^statement\[1\] has an invalid condition: /);
    });

    it("should report a variable that is not available", () => {
      expect(getInvalidConditionMessages(policyWith(`document.title == "a"`))).toEqual([
        'statement[0] has an invalid condition: Unknown variable "document". Available variables: request, principal.'
      ]);
    });
  });

  describe("createDuplicatedActionsErrorMessage", () => {
    it("should create error message", () => {
      const duplicatedActionMaps = getDuplicatedActionMaps(policy);

      const errorMessage = createDuplicatedActionsErrorMessage(duplicatedActionMaps);

      expect(errorMessage).toEqual(
        `statement[0], statement[2], statement[5] includes the same action: 'activity:index'.
statement[1], statement[4] includes the same action: 'bucket:create'.`
      );
    });
  });
});
