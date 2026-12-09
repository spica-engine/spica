import {BadRequestException, NotFoundException} from "@nestjs/common";
import {Test, TestingModule} from "@nestjs/testing";
import {idOf, provideRepository, withId} from "@spica-server/data";
import {contractSuite} from "@spica-server/database-testing";
import {ID_TYPES, IdTypes} from "@spica-server/interface-data";
import {POLICY_REPOSITORY} from "@spica-server/interface-passport-policy";
import * as CRUD from "../src/crud";
import {PolicyService} from "../src/policy.service";

contractSuite("policy crud replace", engine => {
  let module: TestingModule;
  let policies: PolicyService;

  const policy = (name: string) => ({
    name,
    description: `${name} policy`,
    statement: [{action: "bucket:index", module: "bucket", resource: {include: ["*"], exclude: []}}]
  });

  beforeEach(async () => {
    module = await Test.createTestingModule({
      imports: [engine.module()],
      providers: [provideRepository(POLICY_REPOSITORY), PolicyService]
    }).compile();
    await module.init();
    policies = module.get(PolicyService);
  });

  afterEach(() => module.close());

  it("should accept a replacement that changes nothing", async () => {
    const id = idOf(await CRUD.insert(policies, policy("a") as any));

    await expect(CRUD.replace(policies, withId(policy("a"), id) as any)).resolves.toBeTruthy();
  });

  it("should replace the policy", async () => {
    const id = idOf(await CRUD.insert(policies, policy("a") as any));

    await CRUD.replace(policies, withId(policy("renamed"), id) as any);

    expect(await policies.findById(id)).toMatchObject({name: "renamed"});
  });

  it("should answer 404 for a policy that does not exist", async () => {
    const missing = module.get<IdTypes>(ID_TYPES).forCollection("policies").generate();

    await expect(CRUD.replace(policies, withId(policy("a"), missing) as any)).rejects.toThrow(
      NotFoundException
    );
  });
});

contractSuite("policy crud conditions", engine => {
  let module: TestingModule;
  let policies: PolicyService;

  const policy = (...conditions: (string | undefined)[]) => ({
    name: "conditional",
    description: "conditional policy",
    statement: conditions.map(condition => ({
      action: "bucket:index",
      module: "bucket",
      ...(condition === undefined ? {} : {condition})
    }))
  });

  beforeEach(async () => {
    module = await Test.createTestingModule({
      imports: [engine.module()],
      providers: [provideRepository(POLICY_REPOSITORY), PolicyService]
    }).compile();
    await module.init();
    policies = module.get(PolicyService);
  });

  afterEach(() => module.close());

  it("should store the condition of a statement", async () => {
    const condition = `request.method == "GET"`;

    const inserted = await CRUD.insert(policies, policy(condition) as any);

    expect(await policies.findById(idOf(inserted))).toMatchObject({
      statement: [{action: "bucket:index", condition}]
    });
  });

  it("should store the same action with different conditions", async () => {
    const inserted = await CRUD.insert(
      policies,
      policy(`request.method == "GET"`, `principal.kind == "identity"`) as any
    );

    const stored = await policies.findById(idOf(inserted));

    expect(stored.statement).toHaveLength(2);
  });

  it("should reject the same action with the same condition", async () => {
    await expect(
      CRUD.insert(policies, policy(`request.method == "GET"`, `request.method == "GET"`) as any)
    ).rejects.toThrow(BadRequestException);
  });

  it("should reject a condition with a syntax error on insert", async () => {
    await expect(CRUD.insert(policies, policy(`request.method ==`) as any)).rejects.toThrow(
      BadRequestException
    );
  });

  it("should reject a condition that uses an unknown variable on insert", async () => {
    await expect(CRUD.insert(policies, policy(`document.title == "a"`) as any)).rejects.toThrow(
      'statement[0] has an invalid condition: Unknown variable "document". Available variables: request, principal.'
    );
  });

  it("should reject an invalid condition on replace and keep the stored policy", async () => {
    const id = idOf(await CRUD.insert(policies, policy(`request.method == "GET"`) as any));

    await expect(
      CRUD.replace(policies, withId(policy(`request.method ==`), id) as any)
    ).rejects.toThrow(BadRequestException);

    expect(await policies.findById(id)).toMatchObject({
      statement: [{condition: `request.method == "GET"`}]
    });
  });

  it("should remove the condition when a policy is replaced without it", async () => {
    const id = idOf(await CRUD.insert(policies, policy(`request.method == "GET"`) as any));

    await CRUD.replace(policies, withId(policy(undefined), id) as any);

    expect((await policies.findById(id)).statement[0]).not.toHaveProperty("condition");
  });
});
