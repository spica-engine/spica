import {createServer, Server} from "http";
import {AddressInfo, connect} from "net";
import {once} from "events";
import WebSocket from "ws";
import {WsAdapter} from "@spica-server/core-websocket";

describe("WsAdapter", () => {
  let server: Server;
  let port: number;

  beforeEach(async () => {
    server = createServer();
    new WsAdapter(server as any).create(0, {path: "/stream"});
    await once(server.listen(0), "listening");
    port = (server.address() as AddressInfo).port;
  });

  afterEach(done => {
    server.close(done);
  });

  async function open() {
    const client = new WebSocket(`ws://localhost:${port}/stream`);
    await once(client, "open");
    return client;
  }

  it("should drop a client that sends an unmasked frame", async () => {
    const client = await open();
    // A text frame without the mask bit, which clients are required to set.
    client["_socket"].write(Buffer.from([0x81, 0x02, 0x68, 0x69]));

    const [code] = await once(client, "close");

    expect(code).toEqual(1002);
    (await open()).close();
  });

  it("should drop an upgrade request with a url that can not be parsed", async () => {
    const socket = connect(port);
    socket.write(
      "GET // HTTP/1.1\r\nHost: localhost\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n"
    );
    socket.resume();

    await once(socket, "close");

    (await open()).close();
  });
});
