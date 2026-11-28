import { Router } from 'express';
import { describe, expect, it, vi } from 'vitest';
import { Application } from '@/app/application.js';
import { AppContainer } from '@/core/container/app.container.js';
import type { AppModule } from '@/core/modules/app.module.js';

const moduleStub = (name: string, configure: () => Promise<void>, dispose: () => Promise<void>) =>
  ({
    name,
    mountPath: `/${name}`,
    router: Router(),
    configure: vi.fn(configure),
    dispose: vi.fn(dispose),
  }) satisfies AppModule;

const testContainer = () => {
  const container = new AppContainer();
  vi.spyOn(container, 'connect').mockResolvedValue(undefined);
  vi.spyOn(container, 'dispose').mockResolvedValue(undefined);

  return container;
};

describe('Application lifecycle (R1)', () => {
  it('rolls back configured modules and the container when a later configure fails', async () => {
    const first = moduleStub(
      'first',
      () => Promise.resolve(),
      () => Promise.resolve(),
    );
    const second = moduleStub(
      'second',
      () => Promise.reject(new Error('boom')),
      () => Promise.resolve(),
    );
    const container = testContainer();
    const app = new Application(container, [first, second]);

    await expect(app.initialize()).rejects.toThrow('boom');
    await app.stop();

    expect(first.dispose).toHaveBeenCalledTimes(1);
    expect(second.dispose).not.toHaveBeenCalled();
    expect(container.dispose).toHaveBeenCalledTimes(1);
  });

  it('still disposes the container when one module disposal fails', async () => {
    const bad = moduleStub(
      'bad',
      () => Promise.resolve(),
      () => Promise.reject(new Error('dispose')),
    );
    const container = testContainer();
    const error = vi.spyOn(container.logger, 'error').mockImplementation(() => container.logger);
    const app = new Application(container, [bad]);

    await app.initialize();

    await expect(app.stop()).resolves.toBeUndefined();
    expect(bad.dispose).toHaveBeenCalledTimes(1);
    expect(container.dispose).toHaveBeenCalledTimes(1);
    expect(error).toHaveBeenCalledWith(
      expect.objectContaining({ errors: expect.arrayContaining([expect.any(Error)]) }),
      'disposal errors',
    );
  });
});
