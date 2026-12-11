import {withId} from "@spica-server/data";
import {ApiKeyStrategy} from "@spica-server/passport-apikey";

describe("ApiKeyStrategy", () => {
  const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60 * 1000);
  const inFuture = () => new Date(Date.now() + 60 * 60 * 1000);

  let repository: {findActiveByKey: jest.Mock; markUsed: jest.Mock};
  let strategy: ApiKeyStrategy;

  beforeEach(() => {
    repository = {findActiveByKey: jest.fn(), markUsed: jest.fn().mockResolvedValue(1)};
    strategy = new ApiKeyStrategy(repository as any);
  });

  it("should authenticate an apikey that has not expired", async () => {
    const apiKey = withId({key: "k", expires_at: inFuture(), last_used_at: new Date()}, "1");
    repository.findActiveByKey.mockResolvedValue(apiKey);

    expect(await strategy.validate("k")).toBe(apiKey);
  });

  it("should reject an expired apikey", async () => {
    repository.findActiveByKey.mockResolvedValue(
      withId({key: "k", expires_at: minutesAgo(1)}, "1")
    );

    expect(await strategy.validate("k")).toBeNull();
    expect(repository.markUsed).not.toHaveBeenCalled();
  });

  it("should authenticate an apikey without expiration", async () => {
    const apiKey = withId({key: "k"}, "1");
    repository.findActiveByKey.mockResolvedValue(apiKey);

    expect(await strategy.validate("k")).toBe(apiKey);
  });

  it("should reject an unknown apikey", async () => {
    repository.findActiveByKey.mockResolvedValue(null);

    expect(await strategy.validate("k")).toBeNull();
  });

  it("should record the first usage", async () => {
    repository.findActiveByKey.mockResolvedValue(withId({key: "k", expires_at: inFuture()}, "1"));

    await strategy.validate("k");

    expect(repository.markUsed).toHaveBeenCalledTimes(1);
    expect(repository.markUsed).toHaveBeenCalledWith("1", expect.any(Date), expect.any(Date));
  });

  it("should not record usage again within the refresh interval", async () => {
    repository.findActiveByKey.mockResolvedValue(
      withId({key: "k", expires_at: inFuture(), last_used_at: minutesAgo(1)}, "1")
    );

    await strategy.validate("k");

    expect(repository.markUsed).not.toHaveBeenCalled();
  });

  it("should record usage once the refresh interval has passed", async () => {
    repository.findActiveByKey.mockResolvedValue(
      withId({key: "k", expires_at: inFuture(), last_used_at: minutesAgo(11)}, "1")
    );

    await strategy.validate("k");

    expect(repository.markUsed).toHaveBeenCalledTimes(1);
  });

  it("should authenticate even when recording usage fails", async () => {
    repository.findActiveByKey.mockResolvedValue(withId({key: "k", expires_at: inFuture()}, "1"));
    repository.markUsed.mockRejectedValue(new Error("write failed"));

    expect(await strategy.validate("k")).toBeTruthy();
  });
});
