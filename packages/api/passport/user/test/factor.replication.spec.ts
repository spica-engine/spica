import {AuthFactor} from "@spica-server/passport-authfactor";
import {ClassCommander, CommandMessenger} from "@spica-server/replication";
import {CommandMessage, IPubSub} from "@spica-server/interface-replication";
import {jest} from "@jest/globals";
import {Subject} from "rxjs";
import speakeasy from "speakeasy";
import {Totp} from "../../authfactor/src/totp";
import {UserController} from "../src/user.controller";

const id = "507f1f77bcf86cd799439011";
const meta = () => ({type: "totp", config: {}});

// A real command store serializes at publish time, so later mutations must not reach other replicas.
class SerializingMemory implements IPubSub<CommandMessage> {
  private messages = new Subject<string>();

  publish(message: CommandMessage) {
    this.messages.next(JSON.stringify(message));
  }

  subscribe(observer: {next: (message: CommandMessage) => void}) {
    return this.messages.subscribe(message => observer.next(JSON.parse(message)));
  }
}

describe("User factor setup across replicas", () => {
  let first: UserController;
  let second: UserController;

  function replica(replicaId: string, memory: SerializingMemory) {
    const authFactor = new AuthFactor(
      new Map([["totp", {instanceFactory: m => new Totp(m), schemaProvider: null}]]),
      null
    );
    const repository: any = {
      findWithAuthFactor: () => Promise.resolve([]),
      setAuthFactor: () => Promise.resolve()
    };
    const commander = new ClassCommander(new CommandMessenger(memory as any, replicaId));
    return new UserController(
      null,
      repository,
      null,
      null,
      null,
      null,
      {} as any,
      authFactor,
      null,
      commander
    );
  }

  const answer = () =>
    speakeasy.totp({
      secret: (first.userFactors.get(id).getMeta() as any).secret,
      encoding: "base32"
    });

  beforeEach(() => {
    jest.useFakeTimers({doNotFake: ["nextTick", "setImmediate", "queueMicrotask"]});
    const memory = new SerializingMemory();
    first = replica("first", memory);
    second = replica("second", memory);
  });

  afterEach(() => jest.useRealTimers());

  it("should complete on a replica other than the one that started", async () => {
    await first.startFactorVerification(id, meta());

    await expect(second.completeFactorVerification(id as any, {answer: answer()})).resolves.toEqual(
      {message: "Verification has been completed successfully."}
    );
  });

  it("should expire the setup on every replica after 5 minutes", async () => {
    await first.startFactorVerification(id, meta());

    jest.advanceTimersByTime(5 * 60 * 1000);

    expect(first.userFactors.has(id)).toBe(false);
    expect(second.userFactors.has(id)).toBe(false);
  });

  it("should not expire a newer setup with the timer of an older one", async () => {
    await first.startFactorVerification(id, meta());
    jest.advanceTimersByTime(4 * 60 * 1000);
    await second.startFactorVerification(id, meta());

    jest.advanceTimersByTime(60 * 1000);

    expect(first.userFactors.has(id)).toBe(true);
    expect(second.userFactors.has(id)).toBe(true);
  });
});
