import { describe, expect, it, vi } from 'vitest';
import { E2eeDeviceService } from '@/modules/e2ee/logic/e2ee-device.service.js';
import { E2eeDeviceRecord } from '@/modules/e2ee/logic/entities/e2ee-device-record.js';

const at = new Date('2026-11-25T00:00:00.000Z');

const registration = {
  signingPublicKey: 'signing',
  identityPublicKey: 'identity',
  identitySignature: 'identity-signature',
  signedPrekey: { id: 1, publicKey: 'prekey', signature: 'prekey-signature' },
  oneTimePrekeys: [
    { id: 1, publicKey: 'one-1' },
    { id: 2, publicKey: 'one-2' },
    { id: 3, publicKey: 'one-3' },
  ],
};

const existing = new E2eeDeviceRecord(
  '00000000-0000-7000-8000-000000000001',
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

function setup() {
  const keys = {
    assertRegistrationInput: vi.fn(),
    assertOneTimePrekey: vi.fn(),
  };
  const registry = {
    create: vi.fn(async () => existing),
    findByUserAndDevice: vi.fn(async () => existing),
    addOneTimePrekeys: vi.fn(async () => true),
  };
  const service = new E2eeDeviceService(registry as never, keys as never);

  return { service, keys, registry };
}

describe('one-time prekey validation (R4)', () => {
  it('validates stable registration material once and each prekey once on registration', async () => {
    const { service, keys } = setup();

    await service.register('user-1', 'device-1', registration);

    expect(keys.assertRegistrationInput).toHaveBeenCalledTimes(1);
    expect(keys.assertOneTimePrekey).toHaveBeenCalledTimes(3);
    expect(keys.assertOneTimePrekey.mock.calls.map((call) => call[0])).toEqual(
      registration.oneTimePrekeys,
    );
  });

  it('does not rebuild signed material for every replenished prekey', async () => {
    const { service, keys, registry } = setup();

    await service.addOneTimePrekeys('user-1', 'device-1', [...registration.oneTimePrekeys]);

    expect(keys.assertRegistrationInput).toHaveBeenCalledTimes(1);
    expect(keys.assertOneTimePrekey).toHaveBeenCalledTimes(3);
    expect(registry.addOneTimePrekeys).toHaveBeenCalledTimes(1);
  });
});
