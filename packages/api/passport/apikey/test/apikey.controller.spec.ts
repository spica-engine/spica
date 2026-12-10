import {INestApplication} from "@nestjs/common";
import {Test} from "@nestjs/testing";
import {ID_TYPES, IdTypes} from "@spica-server/interface-data";
import {CoreTestingModule, Request} from "@spica-server/core-testing";
import {contractSuite} from "@spica-server/database-testing";
import {PassportTestingModule} from "@spica-server/passport-testing";
import {PreferenceTestingModule} from "@spica-server/preference-testing";
import {ApiKeyModule} from "@spica-server/passport-apikey";
import {SchemaModule} from "@spica-server/core-schema";
import {DATE_TIME, OBJECT_ID} from "@spica-server/core-schema";
import {idOf, withId} from "@spica-server/data";

contractSuite("ApiKey", engine => {
  let req: Request;
  let app: INestApplication;
  let newId: () => any;

  beforeEach(async () => {
    const module = await Test.createTestingModule({
      imports: [
        engine.module(),
        CoreTestingModule,
        PreferenceTestingModule,
        PassportTestingModule.initialize(),
        ApiKeyModule.forRoot({realtime: false}),
        SchemaModule.forRoot({formats: [OBJECT_ID, DATE_TIME]})
      ]
    }).compile();

    req = module.get(Request);
    newId = () => module.get<IdTypes>(ID_TYPES).forCollection("apikey").generate();

    app = module.createNestApplication();

    await app.listen(req.socket);
  });

  afterEach(() => app.close());

  describe("find", () => {
    it("should return empty index", async () => {
      const res = await req.get("/passport/apikey", undefined);
      expect(res.body).toEqual({
        meta: {total: 0},
        data: []
      });
    });

    it("should not return empty index", async () => {
      const {body: apiKey} = await req.post("/passport/apikey", {
        name: "test",
        description: "test"
      });
      const res = await req.get("/passport/apikey", undefined);
      expect(res.body).toEqual({
        data: [apiKey],
        meta: {total: 1}
      });
    });

    it("should sort", async () => {
      const {body: firstKey} = await req.post("/passport/apikey", {
        name: "test",
        description: "test"
      });

      const {body: secondKey} = await req.post("/passport/apikey", {
        name: "test1",
        description: "test1"
      });

      const {body: keys} = await req.get(`/passport/apikey`, {sort: JSON.stringify({name: -1})});

      expect(keys).toEqual({
        meta: {total: 2},
        data: [secondKey, firstKey]
      });
    });

    it("should skip", async () => {
      await req.post("/passport/apikey", {
        name: "test",
        description: "test"
      });

      const {body: secondKey} = await req.post("/passport/apikey", {
        name: "test1",
        description: "test1"
      });

      const {body: keys} = await req.get(`/passport/apikey`, {skip: 1});

      expect(keys).toEqual({
        meta: {total: 2},
        data: [secondKey]
      });
    });

    it("should limit", async () => {
      const {body: firstKey} = await req.post("/passport/apikey", {
        name: "test",
        description: "test"
      });

      await req.post("/passport/apikey", {
        name: "test1",
        description: "test1"
      });

      const {body: keys} = await req.get(`/passport/apikey`, {limit: 1});

      expect(keys).toEqual({
        meta: {total: 2},
        data: [firstKey]
      });
    });
  });

  describe("findOne", () => {
    it("should return the apikey", async () => {
      const {body: insertedApiKey} = await req.post("/passport/apikey", {
        name: "test",
        description: "test"
      });
      const {body: apiKey} = await req.get(`/passport/apikey/${idOf(insertedApiKey)}`, undefined);
      expect(apiKey).toEqual(insertedApiKey);
    });

    it("should return 404", async () => {
      const res = await req.get(`/passport/apikey/${newId()}`, undefined).catch(r => r);
      expect(res.statusCode).toBe(404);
    });
  });

  describe("insertOne", () => {
    it("should add new apikey", async () => {
      const {body: apiKey} = await req.post("/passport/apikey", {
        name: "test",
        description: "test"
      });

      expect(idOf(apiKey)).not.toBeFalsy();
      expect(apiKey.name).toBe("test");
      expect(apiKey.description).toBe("test");
      expect(apiKey.key).not.toBeFalsy();
      expect(apiKey.active).toBe(true);
    });

    it("should add apikey with id and key", async () => {
      const id = newId();
      const body = withId({key: "super_secret_key", name: "test", description: "test"}, id);
      const {body: apiKey} = await req.post("/passport/apikey", body);

      expect(apiKey).toEqual(
        withId({...body, active: true, policies: [], expires_at: apiKey.expires_at}, String(id))
      );
    });

    it("should give a default expiration when expires_at is omitted", async () => {
      const {body: apiKey} = await req.post("/passport/apikey", {name: "test"});

      const remaining = new Date(apiKey.expires_at).getTime() - Date.now();
      expect(remaining).toBeGreaterThan(89 * 24 * 60 * 60 * 1000);
      expect(remaining).toBeLessThanOrEqual(90 * 24 * 60 * 60 * 1000);
    });

    it("should keep the requested expiration", async () => {
      const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
      const {body: apiKey} = await req.post("/passport/apikey", {
        name: "test",
        expires_at: expiresAt
      });

      expect(apiKey.expires_at).toBe(expiresAt);
    });

    it("should reject an expiration in the past", async () => {
      const {statusCode} = await req
        .post("/passport/apikey", {name: "test", expires_at: new Date(Date.now() - 1000)})
        .catch(r => r);

      expect(statusCode).toBe(400);
    });

    it("should reject an expiration beyond the maximum", async () => {
      const {statusCode} = await req
        .post("/passport/apikey", {
          name: "test",
          expires_at: new Date(Date.now() + 366 * 24 * 60 * 60 * 1000)
        })
        .catch(r => r);

      expect(statusCode).toBe(400);
    });

    it("should ignore last_used_at sent by the client", async () => {
      const {body: apiKey} = await req.post("/passport/apikey", {
        name: "test",
        last_used_at: new Date().toISOString()
      });

      expect(apiKey.last_used_at).toBeUndefined();
    });

    it("should return validation errors", async () => {
      const {body, statusCode} = await req
        .post("/passport/apikey", {
          description: "test"
        })
        .catch(r => r);
      expect(statusCode).toBe(400);
      expect(body.error).toBe("validation failed");
      expect(body.message).toBe(" must have required property 'name'");
    });
  });

  describe("updateOne", () => {
    it("should update the apiKey", async () => {
      const {body} = await req.post("/passport/apikey", {
        name: "test",
        description: "test"
      });

      const {body: updatedBody} = await req.put(`/passport/apikey/${idOf(body)}`, {
        name: "test1",
        description: "test1",
        active: false
      });

      expect(idOf(updatedBody)).not.toBeFalsy();
      expect(updatedBody.name).toBe("test1");
      expect(updatedBody.description).toBe("test1");
      expect(updatedBody.key).not.toBeFalsy();
      expect(updatedBody.active).toBe(false);
    });

    it("should change the expiration", async () => {
      const {body} = await req.post("/passport/apikey", {name: "test"});
      const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

      const {body: updated} = await req.put(`/passport/apikey/${idOf(body)}`, {
        name: "test",
        expires_at: expiresAt
      });

      expect(updated.expires_at).toBe(expiresAt);
    });

    it("should keep the expiration when it is not sent", async () => {
      const {body} = await req.post("/passport/apikey", {name: "test"});

      const {body: updated} = await req.put(`/passport/apikey/${idOf(body)}`, {name: "renamed"});

      expect(updated.expires_at).toBe(body.expires_at);
    });

    it("should accept the unchanged expiration of an apikey that is about to expire", async () => {
      const {body} = await req.post("/passport/apikey", {name: "test"});

      const {statusCode} = await req.put(`/passport/apikey/${idOf(body)}`, {
        name: "renamed",
        expires_at: body.expires_at,
        last_used_at: body.last_used_at
      });

      expect(statusCode).toBe(200);
    });

    it("should reject an expiration beyond the maximum", async () => {
      const {body} = await req.post("/passport/apikey", {name: "test"});

      const {statusCode} = await req
        .put(`/passport/apikey/${idOf(body)}`, {
          name: "test",
          expires_at: new Date(Date.now() + 366 * 24 * 60 * 60 * 1000)
        })
        .catch(r => r);

      expect(statusCode).toBe(400);
    });

    it("should not update and return 404", async () => {
      const res = await req
        .post(`/passport/apikey/${newId()}`, {
          name: "test1",
          description: "test1",
          active: false
        })
        .catch(r => r);

      expect(res.statusCode).toBe(404);
    });
  });

  describe("delete", () => {
    let insertedApiKey;
    beforeEach(async () => {
      insertedApiKey = (
        await req.post("/passport/apikey", {
          name: "test",
          active: true
        })
      ).body;
    });
    it("should delete apiKey", async () => {
      const response = await req.delete(`/passport/apikey/${idOf(insertedApiKey)}`);
      expect([response.statusCode, response.statusText]).toEqual([204, "No Content"]);

      const apiKeys = (await req.get("/passport/apikey", {})).body;
      expect(apiKeys).toEqual({
        meta: {
          total: 0
        },
        data: []
      });
    });

    it("should throw NotFoundExpection", async () => {
      const {body} = await req.delete(`/passport/apikey/${newId()}`);
      expect([body.statusCode, body.message]).toEqual([404, "Not Found"]);

      const apiKeys = (await req.get("/passport/apikey", {})).body;
      expect(apiKeys).toEqual({
        meta: {
          total: 1
        },
        data: [insertedApiKey]
      });
    });
  });

  describe("attach/detach", () => {
    it("should attach policy to apikey", async () => {
      const insertedApiKey = (
        await req.post("/passport/apikey", {
          name: "test"
        })
      ).body;

      const response = await req.put(`/passport/apikey/${idOf(insertedApiKey)}/policy/test_policy`);
      expect(response.statusCode).toBe(200);
      expect(response.body).toEqual(
        withId(
          {
            key: insertedApiKey.key,
            name: "test",
            active: true,
            policies: ["test_policy"],
            expires_at: insertedApiKey.expires_at
          },
          idOf(insertedApiKey)
        )
      );
    });

    it("should detach policy from apikey", async () => {
      const insertedApiKey = (
        await req.post("/passport/apikey", {
          name: "test"
        })
      ).body;

      await req.put(`/passport/apikey/${idOf(insertedApiKey)}/policy/test_policy`);

      const response = await req.delete(
        `/passport/apikey/${idOf(insertedApiKey)}/policy/test_policy`
      );
      expect([response.statusCode, response.statusText]).toEqual([204, "No Content"]);

      const modifiedApikey = await req.get(`/passport/apikey/${idOf(insertedApiKey)}`);

      expect(modifiedApikey.statusCode).toBe(200);
      expect(modifiedApikey.body).toEqual(
        withId(
          {
            key: insertedApiKey.key,
            name: "test",
            active: true,
            policies: [],
            expires_at: insertedApiKey.expires_at
          },
          idOf(insertedApiKey)
        )
      );
    });
  });
});
