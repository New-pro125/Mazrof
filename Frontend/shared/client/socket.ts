export type ChatSocketEvents = {
  "message:sent": {
    chatId: string;
    body: string;
    senderId: string;
    clientId: string;
  };
  "message:receive": {
    id: string;
    chatId: string;
    body: string;
    createdAt: string;
  };
};

export type SocketTransport = {
  connect: () => void;
  disconnect: () => void;
  emit: <K extends keyof ChatSocketEvents>(event: K, payload: ChatSocketEvents[K]) => void;
  on: <K extends keyof ChatSocketEvents>(
    event: K,
    handler: (payload: ChatSocketEvents[K]) => void,
  ) => () => void;
};

export function createDisconnectedTransport(): SocketTransport {
  const listeners = new Map<keyof ChatSocketEvents, Set<(payload: never) => void>>();

  return {
    connect: () => undefined,
    disconnect: () => undefined,
    emit: () => undefined,
    on: (event, handler) => {
      const set = listeners.get(event) ?? new Set();
      set.add(handler as (payload: never) => void);
      listeners.set(event, set);
      return () => set.delete(handler as (payload: never) => void);
    },
  };
}

let transport: SocketTransport = createDisconnectedTransport();

export function setSocketTransport(next: SocketTransport): void {
  transport = next;
}

export function getSocket(): SocketTransport {
  return transport;
}
