import {describe, it, expect, vi} from "vitest";
import {McpServer} from "@modelcontextprotocol/sdk/server/mcp.js";
import {Client} from "@modelcontextprotocol/sdk/client/index.js";
import {InMemoryTransport} from "@modelcontextprotocol/sdk/inMemory.js";
import {registerAuthTools} from "../../../src/tools/auth";
import type {SpicaClient} from "../../../src/client";

describe("policy statement condition", () => {
  async function connect(post: (path: string, body: unknown) => unknown) {
    const server = new McpServer({name: "test", version: "0.0.0"});
    registerAuthTools(server, {post} as unknown as SpicaClient);
    const client = new Client({name: "test", version: "0.0.0"});
    const [serverTransport, clientTransport] = InMemoryTransport.createLinkedPair();
    await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
    return client;
  }

  const insertPolicy = (statement: object) => ({
    name: "insert_policy",
    arguments: {name: "p", statement: [statement]}
  });

  it("sends the condition of a statement that has no resource", async () => {
    const post = vi.fn(async (_path: string, body: any) => body);
    const client = await connect(post);
    const condition = `request.method == "GET"`;

    const result = await client.callTool(
      insertPolicy({action: "activity:index", module: "activity", condition})
    );

    expect(result.isError).toBeFalsy();
    expect(post).toHaveBeenCalledWith("/passport/policy", {
      name: "p",
      statement: [{action: "activity:index", module: "activity", condition}]
    });
  });

  it("sends the condition of a statement that has a resource", async () => {
    const post = vi.fn(async (_path: string, body: any) => body);
    const client = await connect(post);
    const condition = `principal.kind == "identity"`;

    const result = await client.callTool(
      insertPolicy({
        action: "bucket:data:index",
        module: "bucket:data",
        resource: {include: ["*"], exclude: []},
        condition
      })
    );

    expect(result.isError).toBeFalsy();
    expect(post.mock.calls[0][1]).toMatchObject({statement: [{condition}]});
  });

  it("rejects an empty condition", async () => {
    const post = vi.fn(async (_path: string, body: any) => body);
    const client = await connect(post);

    const result = await client.callTool(
      insertPolicy({action: "activity:index", module: "activity", condition: ""})
    );

    expect(result.isError).toBe(true);
    expect(post).not.toHaveBeenCalled();
  });
});
