import { describe, expect, it, vi } from 'vitest';
import { E2eeDeviceService } from '@/modules/e2ee/logic/e2ee-device.service.js';
import { E2eeDeviceRecord } from '@/modules/e2ee/logic/entities/e2ee-device-record.js';

const at = new Date('2026-11-25T00:00:00.000Z');

function device(deviceId: string): E2eeDeviceRecord {
  return new E2eeDeviceRecord(
    deviceId,
    'user-1',
    'signing',
    'identity',
    'identity-signature',
    1,
    'prekey',
    'prekey-signature',
    at,
    at,
    null,
  );
}

function setup(devices: readonly E2eeDeviceRecord[]) {
  const counts = new Map([
    ['00000000-0000-7000-8000-000000000001', 1],
    ['00000000-0000-7000-8000-000000000003', 2],
  ]);
  const registry = {
    listByUser: vi.fn(async () => [...devices]),
    countOneTimePrekeysByDevices: vi.fn(async () => counts),
    countOneTimePrekeys: vi.fn(() =>
      Promise.reject(new Error('N+1 count is forbidden in device listings')),
    ),
  };
  const service = new E2eeDeviceService(registry as never, {} as never);

  return { service, registry };
}

describe('E2EE device listing (R3)', () => {
  it('uses one bulk count query instead of one query per device', async () => {
    const { service, registry } = setup([
      device('00000000-0000-7000-8000-000000000001'),
      device('00000000-0000-7000-8000-000000000002'),
      device('00000000-0000-7000-8000-000000000003'),
    ]);

    const result = await service.listForUser('user-1', { limit: 50 });

    expect(registry.countOneTimePrekeys).not.toHaveBeenCalled();
    expect(registry.countOneTimePrekeysByDevices).toHaveBeenCalledTimes(1);
    expect(registry.countOneTimePrekeysByDevices).toHaveBeenCalledWith('user-1');
    expect(result.items.map((item) => item.hasOneTimePreKeys)).toEqual([true, false, true]);
    expect(result.nextCursor).toBeNull();
  });

  it('requests one extra row and returns a keyset cursor for the next page', async () => {
    const { service, registry } = setup([
      device('00000000-0000-7000-8000-000000000001'),
      device('00000000-0000-7000-8000-000000000002'),
      device('00000000-0000-7000-8000-000000000003'),
    ]);

    const result = await service.listForUser('user-1', {
      cursor: '00000000-0000-7000-8000-000000000000',
      limit: 2,
    });

    expect(registry.listByUser).toHaveBeenCalledWith('user-1', {
      cursor: '00000000-0000-7000-8000-000000000000',
      limit: 3,
    });
    expect(result.items.map((item) => item.device.deviceId)).toEqual([
      '00000000-0000-7000-8000-000000000001',
      '00000000-0000-7000-8000-000000000002',
    ]);
    expect(result.nextCursor).toBe('00000000-0000-7000-8000-000000000002');
    expect(result.limit).toBe(2);
  });
});
