import {Controller, Get, INestApplication, Post} from "@nestjs/common";
import {CoreTestingModule, Request} from "@spica-server/core-testing";
import {Middlewares} from "@spica-server/core";
import {StatusModule} from "@spica-server/status";
import {Test} from "@nestjs/testing";
import {contractSuite} from "@spica-server/database-testing";
import {PassportTestingModule} from "@spica-server/passport-testing";
import {ATTACH_STATUS_TRACKER} from "@spica-server/interface-status";
import {attachStatusTrackerFactory} from "../src/interceptor";

const MbInKb = 1000 * 1000;

function sleep(ms: number) {
  return new Promise((resolve, _) => setTimeout(resolve, ms));
}

@Controller("test")
export class TestController {
  constructor() {}

  @Get("void")
  void() {}

  @Get()
  get() {
    return "s".repeat(MbInKb);
  }

  @Post()
  insert() {
    return "s".repeat(MbInKb);
  }
}

contractSuite("Status Interceptor", engine => {
  describe("With Module", () => {
    let req: Request;
    let app: INestApplication;

    beforeEach(async () => {
      const module = await Test.createTestingModule({
        imports: [
          engine.module(),
          CoreTestingModule,
          StatusModule.forRoot({expireAfterSeconds: 60 * 60, httpStatusTracking: true}),
          PassportTestingModule.initialize()
        ],
        controllers: [TestController]
      }).compile();

      req = module.get(Request);
      app = module.createNestApplication();

      app.use(Middlewares.JsonBodyParser({limit: 3 * MbInKb, ignoreUrls: []}));

      await app.listen(req.socket);
    });

    afterEach(async () => {
      await app.close();
    });

    it("should track request size and count for get request", async () => {
      await req.get("/test");

      await sleep(1000);
      const res = await req.get("/status/api");

      await sleep(2000);

      expect([res.statusCode, res.statusText]).toEqual([200, "OK"]);
      expect(res.body).toEqual({
        module: "api",
        status: {
          request: {
            current: 1,
            unit: "count"
          },
          uploaded: {
            current: 0,
            unit: "mb"
          },
          downloaded: {
            current: 1,
            unit: "mb"
          }
        }
      });
    });

    it("should track request size and count for post request", async () => {
      const body = {message: "a".repeat(2 * MbInKb)};

      await req.post("/test", body);

      await sleep(1000);
      const res = await req.get("/status/api");

      await sleep(2000);

      expect([res.statusCode, res.statusText]).toEqual([200, "OK"]);

      expect(res.body).toEqual({
        module: "api",
        status: {
          request: {
            current: 1,
            unit: "count"
          },
          uploaded: {
            current: 2,
            unit: "mb"
          },
          downloaded: {
            current: 1,
            unit: "mb"
          }
        }
      });
    });
  });

  describe("ATTACH_STATUS_TRACKER provider", () => {
    async function getTracker(httpStatusTracking: boolean) {
      const module = await Test.createTestingModule({
        imports: [
          engine.module(),
          CoreTestingModule,
          StatusModule.forRoot({expireAfterSeconds: 60 * 60, httpStatusTracking}),
          PassportTestingModule.initialize()
        ]
      }).compile();

      const tracker = module.get(ATTACH_STATUS_TRACKER, {strict: false});
      await module.close();
      return tracker;
    }

    it("should provide a tracker when httpStatusTracking is enabled", async () => {
      expect(typeof (await getTracker(true))).toEqual("function");
    });

    it("should not provide a tracker when httpStatusTracking is disabled", async () => {
      expect(await getTracker(false)).toBeUndefined();
    });
  });

  describe("Without Module", () => {
    let req: Request;
    let app: INestApplication;

    beforeEach(async () => {
      const module = await Test.createTestingModule({
        imports: [engine.module(), CoreTestingModule],
        controllers: [TestController]
      }).compile();

      req = module.get(Request);
      app = module.createNestApplication();

      await app.listen(req.socket);
    });

    afterEach(() => app.close());

    it("should not track request and response ", async () => {
      let res = await req.get("/test");
      expect([res.statusCode, res.statusText]).toEqual([200, "OK"]); // make sure that endpoint still works

      res = await req.get("/status/api");
      expect([res.statusCode, res.statusText]).toEqual([404, "Not Found"]);
      expect(res.body.message).toEqual("Cannot GET /status/api");
    });
  });
});

describe("attachStatusTrackerFactory", () => {
  function track() {
    const service: any = {record: jest.fn().mockResolvedValue(undefined)};
    const res: any = {send: jest.fn(), write: jest.fn(), end: jest.fn()};
    attachStatusTrackerFactory(service)({get: () => "0"} as any, res);
    return {service, res};
  }

  it("should measure the serialized size of an object body", () => {
    const {service, res} = track();

    expect(() => res.send({message: "lost"})).not.toThrow();

    expect(service.record).toHaveBeenCalledWith({
      request: {size: 0},
      response: {size: Buffer.byteLength('{"message":"lost"}')}
    });
  });

  it("should measure string and buffer bodies as they are", () => {
    const {service, res} = track();

    res.write("abc");
    res.end(Buffer.from("de"));

    expect(service.record).toHaveBeenCalledWith({request: {size: 0}, response: {size: 5}});
  });
});
