import {contractSuite} from "@spica-server/database-testing";
import {Request} from "@spica-server/core-testing";
import {BucketApp, startBucketApp} from "../../test/support/bucket-app";
import {idOf} from "@spica-server/data";

contractSuite("Expression Read Rule Relation Chains", engine => {
  let api: BucketApp;
  let req: Request;
  let key: string;

  let profileId: string;
  let memberId: string;
  let orgId: string;
  let childId: string;

  const AUTH = "noop";
  const auth = {Authorization: "USER test"};

  const post = async (bucketId: string, body: object) =>
    (await req.post(`/bucket/${bucketId}/data`, body)).body[key];

  const relation = (bucketId: string, relationType: string) => ({
    type: "relation",
    bucketId,
    relationType
  });

  const open = {read: "true==true", write: "true==true"};

  beforeEach(async () => {
    api = await startBucketApp(engine, {}, {passport: {overriddenStrategyType: "USER"}});
    req = api.req;
    key = api.keyField;

    profileId = idOf(
      await api.createBucket({user: {type: "string"}}, {title: "Profile bucket", acl: open})
    );
    memberId = idOf(
      await api.createBucket(
        {profile: relation(profileId, "onetoone")},
        {title: "Member bucket", acl: open}
      )
    );
    orgId = idOf(
      await api.createBucket(
        {
          owner: relation(memberId, "onetoone"),
          owners: relation(memberId, "onetomany")
        },
        {title: "Organization", acl: open}
      )
    );
  });

  afterEach(() => api.close());

  async function seed(rule: string, mine: boolean) {
    childId = idOf(
      await api.createBucket(
        {name: {type: "string"}, org: relation(orgId, "onetoone")},
        {title: "Child bucket", acl: {read: rule, write: "true==true"}}
      )
    );

    const owned = async (user: string) => post(memberId, {profile: await post(profileId, {user})});

    const mineMember = await owned(mine ? AUTH : "someone");
    const otherMember = await owned("other");

    const mineOrg = await post(orgId, {owner: mineMember, owners: [otherMember, mineMember]});
    const otherOrg = await post(orgId, {owner: otherMember, owners: [otherMember]});

    await post(childId, {name: "mine", org: mineOrg});
    await post(childId, {name: "other", org: otherOrg});
  }

  const names = async () =>
    (await req.get(`/bucket/${childId}/data`, {}, auth)).body.map(d => d.name).sort();

  it("should follow a one to one relation through two hops", async () => {
    await seed("document.org.owner.profile.user == auth.identifier", true);
    expect(await names()).toEqual(["mine"]);
  });

  it("should follow a one to many relation to a field of its relation", async () => {
    await seed("some(document.org.owners.profile.user, [auth.identifier])", true);
    expect(await names()).toEqual(["mine"]);
  });

  it("should return nothing when the user owns no organization", async () => {
    await seed("document.org.owner.profile.user == auth.identifier", false);
    expect(await names()).toEqual([]);
  });

  it("should follow two one to many relations in one path", async () => {
    const groupId = idOf(
      await api.createBucket(
        {name: {type: "string"}, orgs: relation(orgId, "onetomany")},
        {
          title: "Group bucket",
          acl: {
            read: "some(document.orgs.owners.profile.user, [auth.identifier])",
            write: "true==true"
          }
        }
      )
    );

    const owned = async (user: string) => post(memberId, {profile: await post(profileId, {user})});
    const mine = await owned(AUTH);
    const other = await owned("other");
    const mineOrg = await post(orgId, {owners: [other, mine]});
    const otherOrg = await post(orgId, {owners: [other]});

    await post(groupId, {name: "mine", orgs: [otherOrg, mineOrg]});
    await post(groupId, {name: "other", orgs: [otherOrg]});

    const res = await req.get(`/bucket/${groupId}/data`, {}, auth);
    expect(res.body.map(d => d.name)).toEqual(["mine"]);
  });

  it("should apply a write rule that follows relations through a list", async () => {
    const childBucketId = idOf(
      await api.createBucket(
        {name: {type: "string"}, org: relation(orgId, "onetoone")},
        {
          title: "Guarded bucket",
          acl: {
            read: "true==true",
            write: "some(document.org.owners.profile.user, [auth.identifier])"
          }
        }
      )
    );

    const owned = async (user: string) => post(memberId, {profile: await post(profileId, {user})});
    const mine = await owned(AUTH);
    const other = await owned("other");
    const mineOrg = await post(orgId, {owners: [other, mine]});
    const otherOrg = await post(orgId, {owners: [other]});

    await expect(
      req.post(`/bucket/${childBucketId}/data`, {name: "mine", org: mineOrg}, auth)
    ).resolves.toMatchObject({statusCode: 201});
    await expect(
      req.post(`/bucket/${childBucketId}/data`, {name: "other", org: otherOrg}, auth)
    ).rejects.toMatchObject({statusCode: 403});
  });
});
