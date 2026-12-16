import {MongoBucketRuleValidator} from "@spica-server/data-mongodb";

describe("MongoBucketRuleValidator", () => {
  const RELATED_ID = "5f7b1b9c9a1e4a0c8c1d2e3f";
  const MISSING_ID = "5f7b1b9c9a1e4a0c8c1d2e40";
  const stored: Record<string, any> = {
    [RELATED_ID]: {
      _id: RELATED_ID,
      properties: {
        user: {type: "string"},
        profile: {type: "relation", bucketId: MISSING_ID, relationType: "onetoone"}
      }
    }
  };
  const db: any = {
    collection: () => ({findOne: async ({_id}) => stored[String(_id)] ?? null})
  };
  const validator = new MongoBucketRuleValidator(db);
  const bucket = (read: string): any => ({
    acl: {read, write: "true==true"},
    properties: {
      title: {type: "string"},
      owner: {type: "relation", bucketId: RELATED_ID, relationType: "onetoone"},
      owners: {type: "relation", bucketId: RELATED_ID, relationType: "onetomany"},
      address: {type: "object", properties: {city: {type: "string"}}}
    }
  });

  it.each([
    "true==true",
    "document.owner == auth._id",
    "has(document.title) && !(document.title == 'y')",
    "some(document.tags, ['a'])"
  ])("should accept %s", async rule => {
    await expect(validator.validateReadRule(bucket(rule))).resolves.toBeUndefined();
  });

  it.each(["document.owner ==", "nope(document.title)", "has()"])(
    "should reject %s",
    async rule => {
      await expect(validator.validateReadRule(bucket(rule))).rejects.toThrow();
    }
  );

  it.each([
    "document.owner.user == auth._id",
    "some(document.owners.user, [auth._id])",
    "document.address.city == 'x'",
    "document.unknown.nested == 'x'",
    "document.owner.unknown == 'x'"
  ])("should accept the path of %s", async rule => {
    await expect(validator.validateReadRule(bucket(rule))).resolves.toBeUndefined();
  });

  it("should reject a path through a relation to a missing bucket", async () => {
    await expect(
      validator.validateReadRule(bucket("document.owner.profile.user == auth._id"))
    ).rejects.toThrow('"owner.profile" is a relation to a bucket that does not exist.');
  });

  it("should reject a path that goes through a field without fields", async () => {
    await expect(validator.validateReadRule(bucket("document.title.x == 'a'"))).rejects.toThrow(
      "which is a string and has no fields"
    );
  });

  it("should not check field level rules, as before", async () => {
    const withFieldRule: any = {
      acl: {read: "true==true", write: "true==true"},
      properties: {title: {type: "string", acl: "document.title =="}}
    };
    await expect(validator.validateFieldRules(withFieldRule)).resolves.toBeUndefined();
  });
});
