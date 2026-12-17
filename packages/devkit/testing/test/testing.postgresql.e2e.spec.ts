import axios from "axios";
import {start} from "../";
import {SpicaInstance} from "../src/interface";

/**
 * Real-docker integration on PostgreSQL. Opt in with SPICA_E2E_DOCKER=1:
 *
 *   SPICA_E2E_DOCKER=1 SPICA_E2E_VERSION=0.24.2 yarn nx test devkit/testing
 */
const RUN = process.env.SPICA_E2E_DOCKER === "1";
const describeIf = RUN ? describe : describe.skip;
const VERSION = process.env.SPICA_E2E_VERSION || "0.24.2";

describeIf("@spica-devkit/testing on postgresql (integration)", () => {
  jest.setTimeout(300_000);

  let spica: SpicaInstance;
  let http: ReturnType<typeof axios.create>;
  let startError: Error | undefined;

  beforeAll(async () => {
    try {
      spica = await start({
        version: VERSION,
        database: "postgresql",
        postgresVersion: process.env.SPICA_E2E_POSTGRES_VERSION || `18-${VERSION}`,
        installResources: false
      });
      const {data} = await axios.post(`${spica.publicUrl}/passport/identify`, {
        identifier: "spica",
        password: "spica"
      });
      http = axios.create({
        baseURL: spica.publicUrl,
        headers: {Authorization: `IDENTITY ${data.token}`},
        validateStatus: () => true
      });
    } catch (e: any) {
      startError = new Error(e?.message || String(e));
    }
  });

  afterAll(async () => {
    await spica?.teardown();
  });

  beforeEach(() => {
    if (startError) throw startError;
  });

  const createBucket = async () => {
    const {data, status} = await http.post("/bucket", {
      title: "Posts",
      description: "posts",
      primary: "id",
      acl: {read: "true==true", write: "true==true"},
      properties: {
        id: {type: "uuid", title: "id", options: {generated: true}},
        title: {type: "string", title: "title"}
      }
    });
    expect(status).toBe(201);
    return data.id as string;
  };

  const bucketIds = async () =>
    ((await http.get("/bucket")).data as {id: string}[]).map(bucket => bucket.id);

  const documents = async (bucketId: string) =>
    (await http.get(`/bucket/${bucketId}/data`)).data as unknown[];

  it("keeps bucket schemas on bucket-data reset and removes them on bucket reset", async () => {
    const bucketId = await createBucket();
    expect((await http.post(`/bucket/${bucketId}/data`, {title: "Hello"})).status).toBe(201);
    expect(await documents(bucketId)).toHaveLength(1);

    await spica.reset(["bucket-data"]);
    expect(await documents(bucketId)).toHaveLength(0);
    expect(await bucketIds()).toContain(bucketId);

    await spica.reset(["bucket"]);
    expect(await bucketIds()).not.toContain(bucketId);
    const recreated = await createBucket();
    expect((await http.post(`/bucket/${recreated}/data`, {title: "Again"})).status).toBe(201);
  });

  it("clears identities except the default one", async () => {
    const created = await http.post("/passport/identity", {
      identifier: "temp",
      password: "temp-password-1"
    });
    expect(created.status).toBe(201);

    await spica.reset(["identity"]);

    const identifiers = ((await http.get("/passport/identity")).data as any[]).map(
      identity => identity.identifier
    );
    expect(identifiers).toEqual(["spica"]);
  });

  it("resets everything without error", async () => {
    await expect(spica.reset()).resolves.toBeUndefined();
  });
});
