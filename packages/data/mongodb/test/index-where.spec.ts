import {partialFilterExpressionOf, indexWhereProblems} from "@spica-server/data-mongodb";

describe("index where", () => {
  describe("partial filter expression", () => {
    it.each([
      ['document.status == "running"', {status: {$eq: "running"}}],
      ["document.views >= 10", {views: {$gte: 10}}],
      ["document.views < 10", {views: {$lt: 10}}],
      ["document.active == true", {active: {$eq: true}}],
      ['document.stripe.id == "x"', {"stripe.id": {$eq: "x"}}]
    ])("should translate %s", (where, expected) => {
      expect(partialFilterExpressionOf(where)).toEqual(expected);
    });

    it("should translate != null to a type check that excludes null", () => {
      const filter: any = partialFilterExpressionOf("document.status != null");
      expect(filter.status.$type).toEqual(expect.arrayContaining(["string", "number", "bool"]));
      expect(filter.status.$type).not.toContain("null");
    });

    it("should join conditions with $and", () => {
      expect(partialFilterExpressionOf('document.a == 1 && document.b == "x"')).toEqual({
        $and: [{a: {$eq: 1}}, {b: {$eq: "x"}}]
      });
    });
  });

  describe("problems", () => {
    const problems = (options: object) =>
      indexWhereProblems({indexes: [{definition: {a: 1}, options}]});

    it("should accept indexes without a condition", () => {
      expect(problems({unique: true})).toEqual([]);
      expect(indexWhereProblems({})).toEqual([]);
    });

    it("should accept a supported condition", () => {
      expect(problems({where: 'document.a == "x"'})).toEqual([]);
    });

    it("should reject conditions that cannot be an index filter", () => {
      expect(problems({where: 'document.a == "x" || document.b == "y"'})[0]).toContain(
        "not a supported index condition"
      );
      expect(problems({where: 'document.a != "x"'})[0]).toContain('Only "!= null"');
    });

    it("should reject a where that is not a string or that is mixed with partialFilterExpression", () => {
      expect(problems({where: 1})[0]).toContain("not a string");
      expect(problems({where: "document.a == 1", partialFilterExpression: {}})[0]).toContain(
        "both"
      );
    });
  });
});
