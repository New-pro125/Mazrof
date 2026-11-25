import type { AddressInfo, Socket } from 'node:net';
import { createServer, type Server } from 'node:net';
import { Readable } from 'node:stream';
import { afterEach, describe, expect, it } from 'vitest';
import type { AppConfig } from '@/core/config/app.config.js';
import { ClamAvVirusScanner } from '@/modules/media/data/clamav-virus.scanner.js';
import { ClamAvProtocol } from '@/modules/media/logic/clamav-protocol.js';

let server: Server | undefined;
const sockets = new Set<Socket>();

afterEach(async () => {
  for (const socket of sockets) {
    socket.destroy();
  }
  sockets.clear();
  if (server?.listening) {
    await new Promise<void>((resolve) => server?.close(() => resolve()));
  }
  server = undefined;
});

describe('ClamAV response bound (R7)', () => {
  it('fails when the INSTREAM reply exceeds the configured byte cap', async () => {
    server = createServer((socket) => {
      sockets.add(socket);
      socket.once('close', () => sockets.delete(socket));
      socket.write(`${'x'.repeat(100)}\0`);
    });
    await new Promise<void>((resolve) => server?.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as AddressInfo;

    const scanner = new ClamAvVirusScanner(
      {
        clamAv: { host: '127.0.0.1', port, timeoutMs: 1000, maxResponseBytes: 64 },
      } as AppConfig,
      new ClamAvProtocol(),
    );

    await expect(scanner.scan(Readable.from([Buffer.from('bytes')]))).rejects.toThrow(
      /response too large/i,
    );
  });
});
