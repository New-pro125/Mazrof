import { describe, expect, it, vi } from 'vitest';
import { E2eeDeviceService } from '@/modules/e2ee/logic/e2ee-device.service.js';
import { E2eeDeviceRecord } from '@/modules/e2ee/logic/entities/e2ee-device-record.js';

const at = new Date('2026-12-03T00:00:00.000Z');
const deviceId = '00000000-0000-7000-8000-000000000001';

function device(): E2eeDeviceRecord {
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

describe('E2eeDeviceService.findForDevice', () => {
  it('returns the caller listing with prekey availability', async () => {
    const registry = {
      findByUserAndDevice: vi.fn(async () => device()),
      countOneTimePrekeysByDevices: vi.fn(async () => new Map([[deviceId, 2]])),
      countOneTimePrekeys: vi.fn(() =>
        Promise.reject(new Error('findForDevice must not issue a per-device count')),
      ),
    };
    const service = new E2eeDeviceService(registry as never, {} as never);

    const result = await service.findForDevice('user-1', deviceId);

    expect(registry.findByUserAndDevice).toHaveBeenCalledWith('user-1', deviceId);
    expect(registry.countOneTimePrekeysByDevices).toHaveBeenCalledWith('user-1');
    expect(registry.countOneTimePrekeys).not.toHaveBeenCalled();
    expect(result).toMatchObject({ device: { deviceId }, hasOneTimePreKeys: true });
  });

  it('returns null without counting prekeys when the device is unregistered', async () => {
    const registry = {
      findByUserAndDevice: vi.fn(async () => null),
      countOneTimePrekeysByDevices: vi.fn(async () => new Map<string, number>()),
      countOneTimePrekeys: vi.fn(),
    };
    const service = new E2eeDeviceService(registry as never, {} as never);

    await expect(service.findForDevice('user-1', deviceId)).resolves.toBeNull();
    expect(registry.countOneTimePrekeysByDevices).not.toHaveBeenCalled();
  });
});
