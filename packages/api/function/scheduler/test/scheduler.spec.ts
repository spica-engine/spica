import {INestApplication} from "@nestjs/common";
import {Test, TestingModule} from "@nestjs/testing";
import {contractSuite, QuietChangeFeedModule} from "@spica-server/database-testing";
import {event} from "@spica-server/function-queue-proto";
import {FunctionTestBed} from "@spica-server/function/runtime/testing";
import {Scheduler, SchedulerModule} from "@spica-server/function-scheduler";
import {PassThrough} from "stream";
import {WorkerState} from "@spica-server/interface-function-scheduler";
import {getFreeAddress} from "@spica-server/core-testing";

process.env.DISABLE_LOGGER = "true";

contractSuite("Scheduler", engine => {
  let scheduler: Scheduler;
  let app: INestApplication;
  let spawnSpy: jest.SpyInstance;
  let schedulerOptions = {
    invocationLogs: false,
    databaseUri: undefined,
    databaseName: undefined,
    databaseReplicaSet: undefined,
    apiUrl: undefined,
    timeout: 60,
    corsOptions: {
      allowCredentials: true,
      allowedHeaders: ["*"],
      allowedMethods: ["*"],
      allowedOrigins: ["*"]
    },
    maxConcurrency: 2,
    maxWarmWorkers: 10,
    eventConcurrency: 8,
    debug: false,
    logger: false,
    workerLogOutput: ["database"] as ("database" | "stdout")[],
    spawnEntrypointPath: process.env.FUNCTION_SPAWN_ENTRYPOINT_PATH,
    workerNodeOptions: ["--max-semi-space-size=4"],
    tsCompilerPath: process.env.FUNCTION_TS_COMPILER_PATH
  };
  let module: TestingModule;

  function freeWorkers() {
    return Array.from(scheduler["workers"].entries()).filter(
      ([_, w]) => w.state == WorkerState.Fresh
    );
  }

  function activatedWorkers() {
    return Array.from(scheduler["workers"].entries()).filter(
      ([_, w]) => w.state != WorkerState.Fresh
    );
  }

  function allWorkers() {
    return Array.from(scheduler["workers"].entries());
  }

  function warmWorkers() {
    return Array.from(scheduler["workers"].entries()).filter(
      ([_, w]) => w.state == WorkerState.Warm
    );
  }

  function warmingWorkers() {
    return Array.from(scheduler["workers"].entries()).filter(
      ([_, w]) => w.state == WorkerState.Warming
    );
  }

  // A real warm worker signals readiness by opening its event stream (subscribe) after it
  // finishes pre-loading; here we simulate that by promoting every Warming worker to Warm.
  function connectWarmingWorkers() {
    for (const [id, w] of Array.from(scheduler["workers"].entries())) {
      if (w.state == WorkerState.Warming) {
        scheduler.workerSubscribed(id, () => {});
      }
    }
  }

  function makeTarget(id: string) {
    return new event.Target({
      id,
      cwd: meta.cwd,
      handler: "default",
      context: new event.SchedulingContext({env: [], timeout: schedulerOptions.timeout})
    });
  }

  const now = new Date(2015, 1, 1, 1, 1, 31, 0);

  const meta = {
    cwd: undefined,
    entrypoints: {
      build: "index.mjs",
      runtime: "index.mjs"
    },
    outDir: ".build"
  };

  function findWorkerFromEventId(evId: string) {
    return Array.from(scheduler.workers.entries()).find(([id, worker]) =>
      worker.hasSameTarget(evId)
    );
  }

  // Completing an event on the worker serving `targetId`: find an in-flight event mapped to
  // that worker and drive the real complete() path (frees the worker's slot, re-runs
  // process() to hand it the next queued event).
  function completeEvent(targetId: string) {
    const found = findWorkerFromEventId(targetId);
    if (!found) return;
    const [workerId] = found;
    const entry = Array.from(scheduler.eventToWorker.entries()).find(([, wId]) => wId == workerId);
    if (entry) {
      scheduler.complete(entry[0], true);
    }
  }

  // A real worker signals readiness by opening its event stream (subscribe); simulate that
  // for a spawned Initial/Fresh worker.
  function triggerGotWorker(wanted?: string) {
    const [workerId] = Array.from(scheduler.workers.entries()).find(([id, worker]) => {
      if (wanted) return wanted == id;
      return worker.state == WorkerState.Initial || worker.state == WorkerState.Fresh;
    });
    scheduler.workerSubscribed(workerId, () => {});
  }

  function triggerLostWorker(evId: string) {
    const [id, worker] = findWorkerFromEventId(evId);
    scheduler.lostWorker(id);
  }

  beforeEach(async () => {
    process.env.FUNCTION_GRPC_ADDRESS = await getFreeAddress();
    module = await Test.createTestingModule({
      imports: [engine.module(), QuietChangeFeedModule, SchedulerModule.forRoot(schedulerOptions)]
    }).compile();
    module.enableShutdownHooks();

    scheduler = module.get(Scheduler);

    const enqueue = scheduler.enqueue;
    scheduler.enqueue = (event: event.Event) => {
      enqueue.bind(scheduler)(event);
      // we need to trigger this method manually
      // this happens automatically in real scenarios
      triggerGotWorker();
    };

    spawnSpy = jest.spyOn(scheduler.runtimes.get("node"), "spawn");

    app = module.createNestApplication();

    jest.useFakeTimers({doNotFake: ["setImmediate"]});
    jest.setSystemTime(now);

    await app.init();

    meta.cwd = FunctionTestBed.initialize(`export default function() {}`, meta);
    await scheduler.builders.get("javascript").build(meta);

    triggerGotWorker();
  });

  afterEach(async () => {
    scheduler.kill();
    jest.useRealTimers();
    spawnSpy.mockReset();
  });

  it("should spawn on module init", () => {
    expect(spawnSpy).toHaveBeenCalledTimes(1);
  });

  it("should start workers with the configured node options", () => {
    expect(spawnSpy).toHaveBeenCalledWith(
      expect.objectContaining({nodeOptions: ["--max-semi-space-size=4"]})
    );
  });

  it("should not spawn if there is one worker available", () => {
    spawnSpy.mockReset();
    scheduler["scaleWorkers"]();
    expect(spawnSpy).toHaveBeenCalledTimes(0);
  });

  it("should not spawn a second fresh worker while a spawned one is still Initial", () => {
    // A spawned worker sits in Initial for its whole async boot+subscribe window before it
    // graduates to Fresh. scaleWorkers must treat that pending worker as the standby, otherwise
    // every call during the window spawns another. Since nothing trims Fresh workers at runtime,
    // that surplus lingers for the process lifetime (observed as a fresh count stuck at ~6).
    scheduler.workers.clear();

    scheduler["scaleWorkers"]();
    expect(allWorkers().length).toEqual(1);
    const [[, pending]] = allWorkers();
    expect(pending.state).toEqual(WorkerState.Initial);

    // Simulate scaleWorkers firing repeatedly during a burst before the pending worker subscribes.
    spawnSpy.mockReset();
    scheduler["scaleWorkers"]();
    scheduler["scaleWorkers"]();
    scheduler["scaleWorkers"]();

    expect(spawnSpy).not.toHaveBeenCalled();
    expect(allWorkers().length).toEqual(1);
  });

  it("should attach outputs when the event is enqueued", () => {
    const [[id, worker]] = freeWorkers();
    const attachSpy = jest.spyOn(worker, "attach");

    const ev = new event.Event({
      target: new event.Target({
        cwd: meta.cwd,
        handler: "default",
        context: new event.SchedulingContext({env: [], timeout: schedulerOptions.timeout})
      }),
      type: -1 as any
    });

    scheduler.enqueue(ev);

    expect(attachSpy).toHaveBeenCalledTimes(1);
  });

  describe("execution context", () => {
    function enqueueContextless(id: string, worker) {
      const executeSpy = jest.spyOn(worker, "execute");
      scheduler.enqueue(
        new event.Event({
          target: new event.Target({id, cwd: meta.cwd, handler: "default"}),
          type: -1 as any
        })
      );
      return executeSpy.mock.calls.at(-1)[0];
    }

    it("should stamp the reconciled context onto an enqueued event", () => {
      const [[, worker]] = freeWorkers();

      scheduler.reconcileContext(
        new event.Target({id: "ctx_fn"}),
        new event.SchedulingContext({
          env: [new event.SchedulingContext.Env({key: "FOO", value: "bar"})],
          timeout: 7
        })
      );

      const executed = enqueueContextless("ctx_fn", worker);
      expect(executed.target.context.toObject()).toEqual({
        env: [{key: "FOO", value: "bar"}],
        timeout: 7
      });
    });

    it("should fall back to the global default timeout when no context is reconciled", () => {
      const [[, worker]] = freeWorkers();

      const executed = enqueueContextless("no_ctx_fn", worker);
      expect(executed.target.context.toObject().timeout).toEqual(schedulerOptions.timeout);
    });

    it("should clear the stored context when reconciled with null", () => {
      const target = new event.Target({id: "clear_fn"});
      scheduler.reconcileContext(target, new event.SchedulingContext({env: [], timeout: 5}));
      expect(scheduler.contextConfigs.has("clear_fn")).toBe(true);

      scheduler.reconcileContext(target, null);
      expect(scheduler.contextConfigs.has("clear_fn")).toBe(false);
    });
  });

  it("should not accumulate attached output streams across executions on the same worker", () => {
    // Reproduces the duplicate-logs bug: a worker is reused for sequential
    // executions of the same function. Every execution attaches a fresh set of
    // log output streams, so without detaching the previous set the pipes pile
    // up and each console.log is written to the database once per past run
    // (1, then 2, then 3 ... duplicates).
    const outputCount = scheduler["outputs"].length;

    const makeEvent = () =>
      new event.Event({
        target: new event.Target({
          id: "1",
          cwd: meta.cwd,
          handler: "default",
          context: new event.SchedulingContext({env: [], timeout: schedulerOptions.timeout})
        }),
        type: -1 as any
      });

    for (let run = 0; run < 3; run++) {
      scheduler.enqueue(makeEvent());

      const [, worker] = findWorkerFromEventId("1");
      // Exactly one set of output streams must be attached per execution,
      // regardless of how many times the worker has already run.
      expect(worker["_attachedStdouts"].length).toEqual(outputCount);
      expect(worker["_attachedStderrs"].length).toEqual(outputCount);

      // simulate the execution completing so the same worker is reused next run
      completeEvent("1");
    }
  });

  it("should spawn a worker after event scheduled", () => {
    const ev = new event.Event({
      target: new event.Target({
        cwd: meta.cwd,
        handler: "default",
        context: new event.SchedulingContext({env: [], timeout: schedulerOptions.timeout})
      }),
      type: -1 as any
    });

    scheduler.enqueue(ev);

    expect(allWorkers().length).toEqual(2);
    expect(activatedWorkers().length).toEqual(1);
    expect(freeWorkers().length).toEqual(1);
  });

  it("should kill the worker when the execution is timed out", () => {
    const [[id, worker]] = freeWorkers();
    const kill = jest.spyOn(worker, "kill");

    const stream = new PassThrough();
    jest.spyOn(scheduler["outputs"][0], "create").mockReturnValue([stream, stream]);

    const write = jest.spyOn(stream, "write");

    const ev = new event.Event({
      target: new event.Target({
        cwd: meta.cwd,
        handler: "default",
        context: new event.SchedulingContext({env: [], timeout: schedulerOptions.timeout})
      }),
      type: -1 as any
    });
    scheduler.enqueue(ev);
    expect(kill).not.toHaveBeenCalled();
    expect(write).not.toHaveBeenCalled();

    jest.advanceTimersByTime(schedulerOptions.timeout * 1000);

    expect(kill).toHaveBeenCalledTimes(1);
    expect(write).toHaveBeenCalledWith(
      "Function 'default' did not finish within 60 seconds. The worker is being shut down."
    );
  });

  it("should say the worker was idle when the event finished before the timeout", () => {
    const [[id, worker]] = freeWorkers();
    const kill = jest.spyOn(worker, "kill");

    const stream = new PassThrough();
    jest.spyOn(scheduler["outputs"][0], "create").mockReturnValue([stream, stream]);

    const write = jest.spyOn(stream, "write");

    const ev = new event.Event({
      target: new event.Target({
        cwd: meta.cwd,
        handler: "default",
        context: new event.SchedulingContext({env: [], timeout: 10})
      }),
      type: -1 as any
    });
    scheduler.enqueue(ev);
    scheduler.complete(ev.id, true);

    jest.advanceTimersByTime(10 * 1000);

    expect(kill).toHaveBeenCalledTimes(1);
    expect(write).toHaveBeenCalledWith(
      "Worker for function 'default' was idle for 10 seconds and is being shut down."
    );
  });

  it("should pick the minimum timeout value when scheduling", () => {
    const [[id, worker]] = freeWorkers();
    const kill = jest.spyOn(worker, "kill");

    const stream = new PassThrough();
    jest.spyOn(scheduler["outputs"][0], "create").mockReturnValue([stream, stream]);

    const write = jest.spyOn(stream, "write");

    const ev = new event.Event({
      target: new event.Target({
        cwd: meta.cwd,
        handler: "default",
        context: new event.SchedulingContext({env: [], timeout: 10})
      }),
      type: -1 as any
    });
    scheduler.enqueue(ev);

    expect(kill).not.toHaveBeenCalled();
    expect(write).not.toHaveBeenCalled();

    jest.advanceTimersByTime(10 * 1000);

    expect(kill).toHaveBeenCalledTimes(1);
    expect(write).toHaveBeenCalledWith(
      "Function 'default' did not finish within 10 seconds. The worker is being shut down."
    );
  });

  it("should give the same events to the same workers", () => {
    const ev1 = new event.Event({
      target: new event.Target({
        id: "1",
        cwd: meta.cwd,
        handler: "default",
        context: new event.SchedulingContext({env: [], timeout: schedulerOptions.timeout})
      }),
      type: -1 as any
    });

    scheduler.enqueue(ev1);
    // we have to simulate that the ev1 has been completed before another ev1 is enqueued
    // otherwise scheduler will perform concurrent scheduling
    completeEvent("1");

    scheduler.enqueue(ev1);

    expect(allWorkers().length).toEqual(2);
    expect(activatedWorkers().length).toEqual(1);
    expect(freeWorkers().length).toEqual(1);
  });

  it("should take a new worker for different events", () => {
    const ev1 = new event.Event({
      target: new event.Target({
        id: "1",
        cwd: meta.cwd,
        handler: "default",
        context: new event.SchedulingContext({env: [], timeout: schedulerOptions.timeout})
      }),
      type: -1 as any
    });

    const ev2 = new event.Event({
      target: new event.Target({
        id: "2",
        cwd: meta.cwd,
        handler: "default",
        context: new event.SchedulingContext({env: [], timeout: schedulerOptions.timeout})
      }),
      type: -1 as any
    });

    scheduler.enqueue(ev1);
    scheduler.enqueue(ev2);

    expect(scheduler.eventQueue.size).toEqual(0);

    expect(allWorkers().length).toEqual(3);

    const activateds = activatedWorkers();
    expect(activatedWorkers().length).toEqual(2);
    expect(activateds[0][1].hasSameTarget("1")).toEqual(true);
    expect(activateds[1][1].hasSameTarget("2")).toEqual(true);

    expect(freeWorkers().length).toEqual(1);
  });

  it("should perform concurrent scheduling", () => {
    const ev1 = new event.Event({
      target: new event.Target({
        id: "1",
        cwd: meta.cwd,
        handler: "default",
        context: new event.SchedulingContext({env: [], timeout: schedulerOptions.timeout})
      }),
      type: -1 as any
    });

    scheduler.enqueue(ev1);
    scheduler.enqueue(ev1);

    expect(scheduler.eventQueue.size).toEqual(0);

    expect(allWorkers().length).toEqual(3);

    const activateds = activatedWorkers();
    expect(activateds.length).toEqual(2);
    expect(activateds.every(([_, worker]) => worker.hasSameTarget("1"))).toBe(true);

    expect(freeWorkers().length).toEqual(1);
  });

  it("should not exceed the concurreny level", () => {
    // distinct event ids: three concurrent invocations of the same function
    const makeEv = (id: string) =>
      new event.Event({
        id,
        target: new event.Target({
          id: "1",
          cwd: meta.cwd,
          handler: "default",
          context: new event.SchedulingContext({env: [], timeout: schedulerOptions.timeout})
        }),
        type: -1 as any
      });

    scheduler.enqueue(makeEv("e1"));
    scheduler.enqueue(makeEv("e2"));
    scheduler.enqueue(makeEv("e3"));

    // waiting for an available worker
    expect(scheduler.eventQueue.size).toEqual(1);

    expect(allWorkers().length).toEqual(3);

    let activateds = activatedWorkers();
    expect(activateds.length).toEqual(2);
    expect(activateds.every(([_, worker]) => worker.hasSameTarget("1"))).toBe(true);

    expect(freeWorkers().length).toEqual(1);

    // lets complete one of these events
    completeEvent("1");

    expect(scheduler.eventQueue.size).toEqual(0);

    expect(allWorkers().length).toEqual(3);

    activateds = activatedWorkers();
    expect(activateds.length).toEqual(2);
    expect(activateds.every(([_, worker]) => worker.hasSameTarget("1"))).toBe(true);

    expect(freeWorkers().length).toEqual(1);
  });

  describe("per-worker state cleanup (leak guards)", () => {
    function enqueueOne(eventId: string) {
      scheduler.enqueue(
        new event.Event({
          id: eventId,
          target: new event.Target({
            id: "1",
            cwd: meta.cwd,
            handler: "default",
            context: new event.SchedulingContext({env: [], timeout: schedulerOptions.timeout})
          }),
          type: -1 as any
        })
      );
    }

    it("complete() drops the event's worker mapping so it does not accumulate", () => {
      enqueueOne("ev1");
      expect(scheduler.eventToWorker.has("ev1")).toBe(true);

      scheduler.complete("ev1", true);

      expect(scheduler.eventToWorker.has("ev1")).toBe(false);
    });

    it("lostWorker() reports only the events assigned to that worker as lost", () => {
      const enqueuer = {onEventsAreLost: jest.fn()} as any;
      scheduler.enqueuers.add(enqueuer);
      enqueueOne("ev1");
      const [workerId] = findWorkerFromEventId("1");

      scheduler.lostWorker(workerId);

      expect(enqueuer.onEventsAreLost).toHaveBeenCalledWith(["ev1"]);
    });

    it("lostWorker() reports nothing when the worker had no running event", () => {
      const enqueuer = {onEventsAreLost: jest.fn()} as any;
      scheduler.enqueuers.add(enqueuer);
      const [[workerId]] = freeWorkers();

      scheduler.lostWorker(workerId);

      expect(enqueuer.onEventsAreLost).not.toHaveBeenCalled();
    });

    it("lostWorker() clears the worker's timeout, event mappings and log routers", () => {
      enqueueOne("ev1");
      const [workerId] = findWorkerFromEventId("1");

      expect(scheduler.timeouts.has(workerId)).toBe(true);
      expect([...scheduler.eventToWorker.values()]).toContain(workerId);

      scheduler.lostWorker(workerId);

      // no dangling per-worker state left behind for a dead worker
      expect(scheduler.workers.has(workerId)).toBe(false);
      expect(scheduler.timeouts.has(workerId)).toBe(false);
      expect([...scheduler.eventToWorker.values()]).not.toContain(workerId);
      expect(scheduler.logRouters.has(workerId)).toBe(false);
    });

    describe("exit diagnostics", () => {
      let debugSpy: jest.SpyInstance;

      beforeEach(() => {
        scheduler["options"].debug = true;
        debugSpy = jest.spyOn(scheduler["logger"], "debug").mockImplementation(() => {});
      });

      afterEach(() => {
        scheduler["options"].debug = false;
      });

      it("should log the exit code of a worker that exited on its own", () => {
        enqueueOne("ev1");
        const [workerId] = findWorkerFromEventId("1");

        scheduler.lostWorker(workerId, 1, null);

        expect(debugSpy).toHaveBeenCalledWith(`lost a worker ${workerId}, code: 1, signal: null`);
      });

      it("should log the signal of a worker that was killed", () => {
        enqueueOne("ev1");
        const [workerId] = findWorkerFromEventId("1");

        scheduler.lostWorker(workerId, null, "SIGKILL");

        expect(debugSpy).toHaveBeenCalledWith(
          `lost a worker ${workerId}, code: null, signal: SIGKILL`
        );
      });

      it("should forward the code and signal of the worker's exit event to lostWorker", () => {
        enqueueOne("ev1");
        const [workerId, worker] = findWorkerFromEventId("1");
        const lostWorkerSpy = jest.spyOn(scheduler, "lostWorker");

        worker.emit("exit", 137, "SIGKILL");

        expect(lostWorkerSpy).toHaveBeenCalledWith(workerId, 137, "SIGKILL");
      });
    });
  });

  describe("per-worker concurrency routing", () => {
    // Stub workers exercise takeAWorker's capacity logic without spawning processes.
    function stubWorker(target: string, inFlight: number, capacity: number, pending: number) {
      const hasSameTarget = (id: string) => target == id;
      const hasFreeSlot = () => pending > 0 && inFlight < capacity;
      return {
        state: WorkerState.Targeted,
        hasSameTarget,
        canServe(id: string) {
          return hasSameTarget(id) && hasFreeSlot();
        },
        canServeWarm() {
          return false;
        },
        canServeSuperseded() {
          return false;
        },
        isActiveFor(id: string) {
          return hasSameTarget(id);
        },
        isFresh() {
          return false;
        }
      } as any;
    }

    function target(id: string) {
      return new event.Target({
        id,
        cwd: meta.cwd,
        handler: "default",
        context: new event.SchedulingContext({env: [], timeout: schedulerOptions.timeout})
      });
    }

    it("should reuse a same-target worker that still has a free lane", () => {
      scheduler.workers.clear();
      const worker = stubWorker("1", 1, 3, 2);
      scheduler.workers.set("w1", worker);

      const picked = scheduler.takeAWorker(target("1"));

      expect(picked).toBeDefined();
      expect(picked.id).toEqual("w1");
      expect(picked.worker).toBe(worker);
    });

    it("should not reuse a same-target worker whose lanes are all busy", () => {
      scheduler.workers.clear();
      const saturated = stubWorker("1", 3, 3, 0);
      scheduler.workers.set("w1", saturated);

      // No fresh worker to fall back to and concurrency is exhausted for this target.
      const picked = scheduler.takeAWorker(target("1"));

      expect(picked).toBeUndefined();
    });
  });

  describe("per-function concurrency", () => {
    it("stores a concurrency above the default in the sparse map", () => {
      scheduler.reconcileConcurrency(makeTarget("1"), 3);
      expect(scheduler.concurrencyConfigs.get("1")).toEqual(3);
    });

    it("clamps concurrency to the global eventConcurrency max cap", () => {
      // schedulerOptions.eventConcurrency is 8
      scheduler.reconcileConcurrency(makeTarget("1"), 999);
      expect(scheduler.concurrencyConfigs.get("1")).toEqual(8);
    });

    it("drops the entry at the default concurrency (sparse map)", () => {
      scheduler.reconcileConcurrency(makeTarget("1"), 5);
      expect(scheduler.concurrencyConfigs.has("1")).toBe(true);

      scheduler.reconcileConcurrency(makeTarget("1"), 1);
      expect(scheduler.concurrencyConfigs.has("1")).toBe(false);
    });

    it("floors sub-default concurrency to the default (dropped)", () => {
      scheduler.reconcileConcurrency(makeTarget("1"), 0 as any);
      expect(scheduler.concurrencyConfigs.has("1")).toBe(false);
    });
  });

  describe("getStatus", () => {
    it("should report worker counts per function and spare workers separately", () => {
      scheduler.reconcileWarmWorkers(makeTarget("1"), 2);
      scheduler.reconcileWarmWorkers(makeTarget("2"), 1);

      expect(scheduler.getStatus().functions).toEqual({
        "1": {warming: 2, warm: 0, idle: 0, busy: 0, superseded: 0, retiring: 0},
        "2": {warming: 1, warm: 0, idle: 0, busy: 0, superseded: 0, retiring: 0}
      });

      connectWarmingWorkers();

      const status = scheduler.getStatus();
      expect(status.functions["1"]).toEqual({
        warming: 0,
        warm: 2,
        idle: 0,
        busy: 0,
        superseded: 0,
        retiring: 0
      });
      expect(status.functions["2"]).toEqual({
        warming: 0,
        warm: 1,
        idle: 0,
        busy: 0,
        superseded: 0,
        retiring: 0
      });
      expect(status.unit).toEqual("count");
    });

    it("should count a worker serving an event as busy for its function only", () => {
      scheduler.enqueue(
        new event.Event({
          id: "ev",
          type: -1,
          target: makeTarget("1")
        })
      );

      const status = scheduler.getStatus();
      expect(status.functions["1"].busy).toEqual(1);
      expect(Object.keys(status.functions)).toEqual(["1"]);
    });

    it("should count a worker as idle once its event completes", () => {
      scheduler.enqueue(new event.Event({target: makeTarget("1"), type: -1 as any}));
      expect(scheduler.getStatus().functions["1"]).toEqual(
        expect.objectContaining({idle: 0, busy: 1})
      );

      completeEvent("1");

      expect(scheduler.getStatus().functions["1"]).toEqual(
        expect.objectContaining({idle: 1, busy: 0})
      );
    });

    it("should count a superseded worker only as superseded, apart from its replacement", () => {
      scheduler.reconcileConcurrency(makeTarget("1"), 2);
      scheduler.enqueue(new event.Event({target: makeTarget("1"), type: -1 as any}));

      scheduler.supersedeWorkers(makeTarget("1"));

      expect(scheduler.getStatus().functions["1"]).toEqual({
        warming: 1,
        warm: 0,
        idle: 0,
        busy: 0,
        superseded: 1,
        retiring: 0
      });

      connectWarmingWorkers();

      expect(scheduler.getStatus().functions["1"]).toEqual({
        warming: 0,
        warm: 1,
        idle: 0,
        busy: 0,
        superseded: 1,
        retiring: 0
      });
    });

    it("should count an outdated worker as retiring", () => {
      scheduler.reconcileWarmWorkers(makeTarget("1"), 1);
      connectWarmingWorkers();
      const [[, worker]] = warmWorkers();

      worker.markAsOutdated();

      expect(scheduler.getStatus().functions["1"]).toEqual({
        warming: 0,
        warm: 0,
        idle: 0,
        busy: 0,
        superseded: 0,
        retiring: 1
      });
    });

    it("should account for every worker exactly once", () => {
      scheduler.reconcileWarmWorkers(makeTarget("1"), 2);
      connectWarmingWorkers();
      scheduler.reconcileWarmWorkers(makeTarget("2"), 1);
      scheduler.enqueue(new event.Event({target: makeTarget("3"), type: -1 as any}));
      scheduler.supersedeWorkers(makeTarget("3"));

      const {functions, spare} = scheduler.getStatus();
      const perFunction = Object.values(functions).flatMap(counts => Object.values(counts));
      const total = [...perFunction, ...Object.values(spare)].reduce((a, b) => a + b, 0);

      expect(total).toEqual(allWorkers().length);
    });

    it("should count unassigned workers as spare", () => {
      const fresh = freeWorkers().length;
      expect(scheduler.getStatus().spare.fresh).toEqual(fresh);
      expect(scheduler.getStatus().spare.initial).toEqual(allWorkers().length - fresh);
    });
  });

  describe("warm workers", () => {
    it("should spawn warm workers on reconcile and mark them Warm once ready", () => {
      spawnSpy.mockClear();

      scheduler.reconcileWarmWorkers(makeTarget("1"), 2);

      expect(spawnSpy).toHaveBeenCalledTimes(2);
      expect(spawnSpy.mock.calls[0][0].env).toEqual(
        expect.objectContaining({WARM: "true", WARM_CWD: meta.cwd})
      );
      expect(warmingWorkers().length).toEqual(2);
      expect(warmingWorkers().every(([_, w]) => w.hasSameTarget("1"))).toBe(true);

      connectWarmingWorkers();

      expect(warmingWorkers().length).toEqual(0);
      expect(warmWorkers().length).toEqual(2);
    });

    it("should clamp the warm worker count to maxWarmWorkers", () => {
      spawnSpy.mockClear();

      scheduler.reconcileWarmWorkers(makeTarget("1"), 999);

      const warm = warmingWorkers().length + warmWorkers().length;
      expect(warm).toEqual(schedulerOptions.maxWarmWorkers);
    });

    it("should prefer a warm worker over the cold fresh worker on assignment", () => {
      scheduler.reconcileWarmWorkers(makeTarget("1"), 1);
      connectWarmingWorkers();

      const [[warmId]] = warmWorkers();

      // the untouched cold fresh worker from init
      expect(freeWorkers().length).toEqual(1);

      scheduler.enqueue(
        new event.Event({
          target: makeTarget("1"),
          type: -1 as any
        })
      );

      // the warm worker took the event instead of the cold fresh worker
      const worker = scheduler["workers"].get(warmId);
      expect(worker.state).toEqual(WorkerState.Busy);
      expect(worker.hasSameTarget("1")).toBe(true);

      // cold fresh reserve is untouched, and the warm reserve is being refilled
      expect(freeWorkers().length).toEqual(1);
      expect(warmingWorkers().length).toEqual(1);
    });

    it("should not count warm workers against the concurrency limit", () => {
      // maxConcurrency is 2, but 3 concurrent same-target events are all served
      // because the 3 warm workers are not gated by concurrency.
      scheduler.reconcileWarmWorkers(makeTarget("1"), 3);
      connectWarmingWorkers();

      expect(warmWorkers().length).toEqual(3);

      for (let i = 0; i < 3; i++) {
        scheduler.enqueue(new event.Event({target: makeTarget("1"), type: -1 as any}));
      }

      expect(scheduler.eventQueue.size).toEqual(0);

      const busySameTarget = allWorkers().filter(
        ([_, w]) => w.state == WorkerState.Busy && w.hasSameTarget("1")
      );
      expect(busySameTarget.length).toEqual(3);
    });

    it("should graduate a warm worker and reuse it before the reserve", () => {
      scheduler.reconcileWarmWorkers(makeTarget("1"), 1);
      connectWarmingWorkers();

      const [[warmId]] = warmWorkers();

      scheduler.enqueue(new event.Event({target: makeTarget("1"), type: -1 as any}));
      // graduated worker finishes and becomes Targeted (idle, reusable)
      completeEvent("1");

      const graduated = scheduler["workers"].get(warmId);
      expect(graduated.state).toEqual(WorkerState.Targeted);

      // reserve was refilled after the warm worker was consumed
      connectWarmingWorkers();
      expect(warmWorkers().length).toEqual(1);

      // the next event reuses the graduated worker, leaving the reserve intact
      scheduler.enqueue(new event.Event({target: makeTarget("1"), type: -1 as any}));

      expect(scheduler["workers"].get(warmId).state).toEqual(WorkerState.Busy);
      expect(warmWorkers().length).toEqual(1);
    });

    it("should kill warm workers when the reserve is reduced to zero", () => {
      scheduler.reconcileWarmWorkers(makeTarget("1"), 2);
      connectWarmingWorkers();
      expect(warmWorkers().length).toEqual(2);

      const killSpies = warmWorkers().map(([_, w]) => jest.spyOn(w, "kill"));

      scheduler.reconcileWarmWorkers(makeTarget("1"), 0);

      expect(warmWorkers().length).toEqual(0);
      expect(warmingWorkers().length).toEqual(0);
      expect(scheduler.warmConfigs.has("1")).toBe(false);
      killSpies.forEach(spy => expect(spy).toHaveBeenCalledTimes(1));
    });

    it("should trim in-flight warming workers before ready ones when the reserve is reduced", () => {
      scheduler.reconcileWarmWorkers(makeTarget("1"), 1);
      connectWarmingWorkers();

      const [[readyId, readyWorker]] = warmWorkers();
      const readyKill = jest.spyOn(readyWorker, "kill");

      // grow the reserve; the two refills stay Warming because we don't connect them
      scheduler.reconcileWarmWorkers(makeTarget("1"), 3);
      expect(warmWorkers().length).toEqual(1);
      expect(warmingWorkers().length).toEqual(2);

      const warmingKills = warmingWorkers().map(([_, w]) => jest.spyOn(w, "kill"));

      // reduce back to 1: the two in-flight workers are killed, the ready one is kept
      scheduler.reconcileWarmWorkers(makeTarget("1"), 1);

      expect(warmingWorkers().length).toEqual(0);
      expect(warmWorkers().length).toEqual(1);
      expect(scheduler["workers"].get(readyId).state).toEqual(WorkerState.Warm);
      expect(readyKill).not.toHaveBeenCalled();
      warmingKills.forEach(spy => expect(spy).toHaveBeenCalledTimes(1));
    });

    it("should replenish the reserve when a warm worker is lost unexpectedly", () => {
      scheduler.reconcileWarmWorkers(makeTarget("1"), 2);
      connectWarmingWorkers();
      expect(warmWorkers().length).toEqual(2);

      const [[lostId]] = warmWorkers();

      spawnSpy.mockClear();
      // simulate a crash/OOM/external kill: the worker exits while still Warm,
      // i.e. without the Outdated marking that intentional teardown applies
      scheduler.lostWorker(lostId);

      // a replacement is spawned to restore the reserve to its desired size
      expect(spawnSpy).toHaveBeenCalledTimes(1);
      expect(warmWorkers().length).toEqual(1);
      expect(warmingWorkers().length).toEqual(1);

      connectWarmingWorkers();
      expect(warmWorkers().length).toEqual(2);
    });

    it("should not refill when a worker is lost while still warming", () => {
      // a module that hard-crashes during preload dies in Warming; refilling there
      // would spin an unthrottled respawn loop, so lostWorker must not replenish
      scheduler.reconcileWarmWorkers(makeTarget("1"), 1);
      expect(warmingWorkers().length).toEqual(1);

      const [[warmingId]] = warmingWorkers();

      spawnSpy.mockClear();
      scheduler.lostWorker(warmingId);

      expect(spawnSpy).not.toHaveBeenCalled();
    });

    it("should not replenish the reserve while shutting down", () => {
      scheduler.reconcileWarmWorkers(makeTarget("1"), 2);
      connectWarmingWorkers();

      const [[lostId]] = warmWorkers();

      scheduler["disabled"] = true;
      spawnSpy.mockClear();
      scheduler.lostWorker(lostId);

      expect(spawnSpy).not.toHaveBeenCalled();
    });

    it("should refresh the reserve on update: kill outdated workers, respawn fresh, no double-refill", () => {
      // mirrors the engine update flow (outdateWorkers -> reconcileWarmWorkers)
      scheduler.reconcileWarmWorkers(makeTarget("1"), 2);
      connectWarmingWorkers();
      expect(warmWorkers().length).toEqual(2);

      const [[oldId, oldWorker]] = warmWorkers();
      const oldKill = jest.spyOn(oldWorker, "kill");

      // step 1: the update outdates the current reserve (kills warm/warming workers)
      scheduler.outdateWorkers("1");
      expect(oldWorker.state).toEqual(WorkerState.Outdated);
      expect(oldKill).toHaveBeenCalled();
      expect(warmWorkers().length).toEqual(0);

      // step 2: reconcile respawns a fresh reserve with the new code/env
      spawnSpy.mockClear();
      scheduler.reconcileWarmWorkers(makeTarget("1"), 2);
      expect(spawnSpy).toHaveBeenCalledTimes(2);
      expect(warmingWorkers().length).toEqual(2);

      // the outdated workers dying must NOT trigger an extra refill — they exit
      // Outdated, not Warm/Warming, so lostWorker's replenish path is skipped
      spawnSpy.mockClear();
      scheduler.lostWorker(oldId);
      expect(spawnSpy).not.toHaveBeenCalled();
    });

    it("should outdate and kill warm workers when their target is outdated", () => {
      scheduler.reconcileWarmWorkers(makeTarget("1"), 1);
      connectWarmingWorkers();

      const [[, worker]] = warmWorkers();
      const kill = jest.spyOn(worker, "kill");

      scheduler.outdateWorkers("1");

      expect(worker.state).toEqual(WorkerState.Outdated);
      expect(kill).toHaveBeenCalledTimes(1);
      expect(warmWorkers().length).toEqual(0);
    });
  });

  describe("rolling cutover", () => {
    // Pin a Targeted (free-slot) worker to `id`: capacity 2 keeps it Targeted after one event, so
    // it can still serve — the shape a superseded worker needs to keep taking events.
    function activeWorkerFor(id: string) {
      scheduler.reconcileConcurrency(makeTarget(id), 2);
      scheduler.enqueue(new event.Event({target: makeTarget(id), type: -1 as any}));
      return allWorkers().find(
        ([, w]) =>
          w.hasSameTarget(id) && (w.state == WorkerState.Targeted || w.state == WorkerState.Busy)
      );
    }

    function replacementWorkers(id: string) {
      return allWorkers().filter(([, w]) => w.hasSameTarget(id) && w.isReplacement);
    }

    function warmingReplacements(id: string) {
      return replacementWorkers(id).filter(([, w]) => w.state == WorkerState.Warming);
    }

    // a target distinguishable by the code version it carries (baked into WARM_ENV at spawn)
    function versionedTarget(id: string, version: string) {
      return new event.Target({
        id,
        cwd: meta.cwd,
        handler: "default",
        context: new event.SchedulingContext({
          env: [new event.SchedulingContext.Env({key: "VERSION", value: version})],
          timeout: schedulerOptions.timeout
        })
      });
    }

    it("pre-warms one replacement per active worker even when warmWorkers is 0", () => {
      const [, active] = activeWorkerFor("1");
      expect(scheduler.warmConfigs.has("1")).toBe(false);

      spawnSpy.mockClear();
      scheduler.supersedeWorkers(makeTarget("1"));

      expect(active.isSuperseded).toBe(true);
      expect(active.state).toEqual(WorkerState.Targeted);
      expect(scheduler.replacementConfigs.get("1").desired).toBe(1);
      expect(replacementWorkers("1").length).toBe(1);
      expect(spawnSpy).toHaveBeenCalledTimes(1);
    });

    it("keeps replacements alive when the steady-state warm reconcile runs with 0", () => {
      activeWorkerFor("1");
      scheduler.supersedeWorkers(makeTarget("1"));
      expect(replacementWorkers("1").length).toBe(1);

      // mirrors the plan-executor: reconcileWarmWorkers(target, 0) for a warmWorkers:0 function
      scheduler.reconcileWarmWorkers(makeTarget("1"), 0);

      expect(replacementWorkers("1").length).toBe(1);
    });

    it("serves a fresh replacement over the superseded worker and retires the old one", () => {
      const [, active] = activeWorkerFor("1");
      scheduler.supersedeWorkers(makeTarget("1"));

      // the replacement finishes preloading and becomes ready
      connectWarmingWorkers();
      const [[, replacement]] = replacementWorkers("1");
      expect(replacement.state).toEqual(WorkerState.Warm);

      scheduler.enqueue(new event.Event({target: makeTarget("1"), type: -1 as any}));

      // the warm replacement took the event...
      expect(
        replacement.state == WorkerState.Targeted || replacement.state == WorkerState.Busy
      ).toBe(true);
      // ...and the superseded worker was retired
      expect(active.state).toEqual(WorkerState.Outdated);
    });

    it("retires a superseded worker without killing it, so its last response can still land", () => {
      // Regression: killing a retired worker on isIdle() races the delivery of its just-completed
      // event's response and strands that request (observed end-to-end as one hung request per
      // update). Retirement must only mark it Outdated; the execution timeout reaps it.
      const [, active] = activeWorkerFor("1");
      completeEvent("1"); // handler finished — response may still be in flight
      expect(active.isIdle()).toBe(true);

      const killSpy = jest.spyOn(active, "kill");
      scheduler.supersedeWorkers(makeTarget("1"));
      connectWarmingWorkers();

      scheduler.enqueue(new event.Event({target: makeTarget("1"), type: -1 as any}));

      expect(active.state).toEqual(WorkerState.Outdated);
      expect(killSpy).not.toHaveBeenCalled();
    });

    it("keeps serving from the superseded worker when no replacement is ready yet", () => {
      const [, active] = activeWorkerFor("1");
      scheduler.supersedeWorkers(makeTarget("1"));
      // replacement stays Warming (not connected)

      const executeSpy = jest.spyOn(active, "execute");
      spawnSpy.mockClear();

      scheduler.enqueue(new event.Event({target: makeTarget("1"), type: -1 as any}));

      // the still-hot old worker served it rather than cold-spawning a fresh one
      expect(executeSpy).toHaveBeenCalledTimes(1);
      expect(active.isSuperseded).toBe(true);
    });

    it("force-retires surviving superseded workers when the grace period elapses", () => {
      const [, active] = activeWorkerFor("1");
      scheduler.supersedeWorkers(makeTarget("1"));
      // replacements never become ready (simulating a version that crashes on preload)

      expect(active.isSuperseded).toBe(true);
      expect(active.state).toEqual(WorkerState.Targeted);

      jest.advanceTimersByTime(30_000);

      expect(active.state).toEqual(WorkerState.Outdated);
      expect(scheduler.replacementConfigs.has("1")).toBe(false);
    });

    it("retires the old warm reserve so only fresh warm workers stay servable (warmWorkers > 0)", () => {
      const [, active] = activeWorkerFor("1");

      // an existing warm reserve holding the OLD code
      scheduler.reconcileWarmWorkers(makeTarget("1"), 2);
      connectWarmingWorkers();
      const oldReserve = warmWorkers().filter(([, w]) => w.hasSameTarget("1"));
      expect(oldReserve.length).toBe(2);
      expect(oldReserve.every(([, w]) => w.canServeWarm("1"))).toBe(true);

      scheduler.supersedeWorkers(makeTarget("1"));

      // every old warm worker is retired the instant supersede runs — none can be picked
      expect(oldReserve.every(([, w]) => w.state == WorkerState.Outdated)).toBe(true);
      expect(oldReserve.some(([, w]) => w.canServeWarm("1"))).toBe(false);
      // the active worker is superseded (still serving) and fresh replacements were pre-warmed
      expect(active.isSuperseded).toBe(true);
      expect(replacementWorkers("1").length).toBe(1);
    });

    it("lets the refreshed steady-state reserve also retire a superseded worker", () => {
      const [, active] = activeWorkerFor("1");
      scheduler.supersedeWorkers(makeTarget("1"));

      // the refreshed steady-state reserve comes up (new code), independent of the replacements
      scheduler.reconcileWarmWorkers(makeTarget("1"), 2);
      connectWarmingWorkers();

      scheduler.enqueue(new event.Event({target: makeTarget("1"), type: -1 as any}));

      // a fresh steady-state warm worker taking the event retires the stale worker too
      expect(active.state).toEqual(WorkerState.Outdated);
    });

    it("discards stale in-flight replacements and rebuilds from the newest code on a second update", () => {
      activeWorkerFor("1");

      scheduler.supersedeWorkers(versionedTarget("1", "v2"));
      const [[, staleReplacement]] = warmingReplacements("1");
      expect(staleReplacement.state).toEqual(WorkerState.Warming);

      // a second update lands while the v2 replacement is still preloading
      spawnSpy.mockClear();
      scheduler.supersedeWorkers(versionedTarget("1", "v3"));

      // the v2 replacement — which preloaded now-stale code — is discarded
      expect(staleReplacement.state).toEqual(WorkerState.Outdated);

      // and a brand-new replacement is spawned carrying the newest (v3) code
      expect(spawnSpy).toHaveBeenCalledTimes(1);
      expect(scheduler.replacementConfigs.get("1").target.context.toObject().env).toEqual([
        {key: "VERSION", value: "v3"}
      ]);
      const fresh = warmingReplacements("1");
      expect(fresh.length).toBe(1);
      expect(fresh[0][1]).not.toBe(staleReplacement);
    });

    it("clears transient cutover state when the function is hard-outdated mid-cutover", () => {
      const [, active] = activeWorkerFor("1");
      scheduler.supersedeWorkers(makeTarget("1"));
      expect(scheduler.replacementConfigs.has("1")).toBe(true);
      expect(scheduler.supersedeTimers.has("1")).toBe(true);

      // the function is deleted/deactivated while its cutover is still in flight
      scheduler.outdateWorkers("1");

      // no lingering config or timer left behind for a function that's no longer cutting over
      expect(scheduler.replacementConfigs.has("1")).toBe(false);
      expect(scheduler.supersedeTimers.has("1")).toBe(false);
      expect(active.state).toEqual(WorkerState.Outdated);
      expect(warmingReplacements("1").length).toBe(0);
    });

    it("hard-outdates workers (no cutover) when the function has no active workers", () => {
      // no traffic yet — nothing to roll over
      spawnSpy.mockClear();
      scheduler.supersedeWorkers(makeTarget("1"));

      expect(replacementWorkers("1").length).toBe(0);
      expect(scheduler.replacementConfigs.has("1")).toBe(false);
    });
  });

  describe("onModuleDestroy", () => {
    function getEvent(id: string) {
      return new event.Event({
        target: new event.Target({
          id,
          cwd: meta.cwd,
          handler: "default",
          context: new event.SchedulingContext({env: [], timeout: schedulerOptions.timeout})
        }),
        type: -1 as any
      });
    }

    function onFreeWorkersAreKilled() {
      return new Promise((resolve, reject) => {
        const kill = scheduler.killFreeWorkers;
        scheduler.killFreeWorkers = () => {
          return kill
            .bind(scheduler)()
            .then(() => {
              resolve("");
            });
        };
      });
    }

    function onEventQueueIsEmpty() {
      return new Promise((resolve, reject) => {
        const clear = scheduler.eventQueue.clear;
        scheduler.eventQueue.clear = () => {
          clear.bind(scheduler.eventQueue)();
          resolve("");
        };
      });
    }

    // function onWorkerTimeoutExceeded() {
    //   return new Promise((resolve, reject) => {
    //     setTimeout(resolve, schedulerOptions.timeout);
    //   });
    // }

    it("should clean up if there is no busy worker", async () => {
      expect(allWorkers().length).toEqual(1);
      expect(freeWorkers().length).toEqual(1);

      await module.close();

      expect(allWorkers().length).toEqual(0);
    });

    it("should wait until last worker gets killed", done => {
      const copyDone = done;
      done = undefined;

      const ev1 = getEvent("1");

      scheduler.enqueue(ev1);

      expect(activatedWorkers().length).toEqual(1);
      expect(freeWorkers().length).toEqual(1);

      onFreeWorkersAreKilled().then(() => {
        // to be sure this promise has resolved before module close
        done = copyDone;
        expect(activatedWorkers().length).toEqual(1);
        expect(freeWorkers().length).toEqual(0);
        triggerLostWorker("1");
      });

      app.close().then(() => {
        expect(allWorkers().length).toEqual(0);
        done();
      });
    });

    it("should clear event queue", done => {
      const copyDone = done;
      done = undefined;

      jest.useRealTimers();

      const ev1 = getEvent("1");

      scheduler.enqueue(ev1);
      scheduler.enqueue(ev1);
      scheduler.enqueue(ev1);

      // last event is still be in the event queue because of the concurrency limit
      expect(scheduler.eventQueue.size).toEqual(1);

      module.close().then(() => {
        expect(allWorkers().length).toEqual(0);
        expect(scheduler.eventQueue.size).toEqual(0);
        done();
      });

      onEventQueueIsEmpty().then(() => {
        // to be sure this promise has resolved before module close
        done = copyDone;
        expect(scheduler.eventQueue.size).toEqual(0);
        triggerLostWorker("1");
        triggerLostWorker("1");
      });
    });
  });
});
