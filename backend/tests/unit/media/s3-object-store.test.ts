import { S3Client } from '@aws-sdk/client-s3';
import { Container } from 'inversify';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AppConfig } from '@/core/config/app.config.js';
import { CORE_TYPES } from '@/core/container/core.types.js';
import { S3ObjectStore } from '@/modules/media/data/s3-object.store.js';
import { MediaPresignOptions } from '@/modules/media/logic/media-presign.options.js';
import type { ObjectStore } from '@/modules/media/logic/ports/object-store.js';
import { MediaModule } from '@/modules/media/media.module.js';
import { MEDIA_TYPES } from '@/modules/media/media.types.js';

const config = {
  media: {
    bucket: 'bucket',
    region: 'us-east-1',
    endpoint: 'http://localhost:9000',
    accessKeyId: 'key',
    secretAccessKey: 'secret',
    forcePathStyle: true,
    maxBytes: 100,
    allowedContentTypes: ['image/png'],
    presignTtlSeconds: 60,
    scanRequired: true,
  },
} as unknown as AppConfig;

describe('S3ObjectStore', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('destroys the underlying client when disposed', async () => {
    const destroy = vi.spyOn(S3Client.prototype, 'destroy');
    const store = new S3ObjectStore(config, new MediaPresignOptions());

    await store.dispose();

    expect(destroy).toHaveBeenCalledOnce();
  });
});

describe('MediaModule disposal (R8)', () => {
  it('disposes the object store before unbinding the module container', async () => {
    const root = new Container();
    root.bind<AppConfig>(CORE_TYPES.Config).toConstantValue({} as AppConfig);
    root.bind(CORE_TYPES.OpenApiRegistry).toConstantValue({ register: vi.fn() } as never);
    root.bind(CORE_TYPES.RateLimiterFactory).toConstantValue({
      create: () => ({ handle: vi.fn() }),
    } as never);
    root.bind(CORE_TYPES.RequireAuth).toConstantValue({ handle: vi.fn() } as never);
    root.bind(CORE_TYPES.RequireVerifiedEmail).toConstantValue({ handle: vi.fn() } as never);

    const module = new MediaModule(root);
    const calls: string[] = [];
    const store = {
      dispose: () => {
        calls.push('dispose');

        return Promise.resolve();
      },
    };
    module.mediaContainer
      .rebind<ObjectStore>(MEDIA_TYPES.ObjectStore)
      .toConstantValue(store as ObjectStore);

    await module.dispose();

    expect(calls).toEqual(['dispose']);
    expect(() => module.mediaContainer.get<ObjectStore>(MEDIA_TYPES.ObjectStore)).toThrow();
  });
});
