import {
  createDisconnectedTransport,
  getSocket,
  setSocketTransport,
} from "@/shared/client/socket";

describe("typed socket adapter", () => {
  afterEach(() => setSocketTransport(createDisconnectedTransport()));

  it("disconnected transport keeps listeners but emits nothing", () => {
    const transport = createDisconnectedTransport();
    const handler = jest.fn();
    const off = transport.on("message:receive", handler);
    transport.emit("message:receive", {
      id: "m1",
      chatId: "c1",
      body: "hi",
      createdAt: "2026-01-01T00:00:00.000Z",
    });
    expect(handler).not.toHaveBeenCalled();
    off();
  });

  it("setSocketTransport swaps in a transport while keeping the same API", () => {
    const fake = {
      connect: jest.fn(),
      disconnect: jest.fn(),
      emit: jest.fn(),
      on: jest.fn(() => jest.fn()),
    };
    setSocketTransport(fake);
    getSocket().emit("message:sent", {
      chatId: "c1",
      body: "hi",
      senderId: "u1",
      clientId: "tmp-1",
    });
    expect(fake.emit).toHaveBeenCalledWith("message:sent", {
      chatId: "c1",
      body: "hi",
      senderId: "u1",
      clientId: "tmp-1",
    });
  });
});
