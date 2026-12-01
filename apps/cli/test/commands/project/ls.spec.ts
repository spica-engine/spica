import docker from "dockerode";
import {list} from "../../../src/commands/project/ls";

describe("project ls", () => {
  const now = new Date("2024-01-01T00:00:00Z").getTime();

  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(now);
    jest
      .spyOn(docker.prototype, "listNetworks")
      .mockResolvedValue([{Labels: {namespace: "demo"}}] as any);
    jest.spyOn(console, "table").mockImplementation(() => {});
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  function mockContainers(createdSecondsAgo: number) {
    const created = now / 1000 - createdSecondsAgo;
    const container = (name: string, image: string) => ({
      Names: [`/demo-${name}`],
      Image: image,
      State: "running",
      Status: "Up",
      Ports: [{IP: "0.0.0.0", PublicPort: 80}],
      Created: created
    });
    jest
      .spyOn(docker.prototype, "listContainers")
      .mockResolvedValue([
        container("api", "spicaengine/api:1.0.0"),
        container("spica", "spicaengine/panel:1.0.0"),
        container("ingress", "nginx")
      ] as any);
  }

  it("shows the time elapsed since the api container was created", async () => {
    mockContainers(2 * 60 * 60);

    await list();

    const [rows] = (console.table as jest.Mock).mock.calls[0];
    expect(rows[0].AGE).toBe("2h");
  });
});
