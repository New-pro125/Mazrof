import { describe, expect, it } from 'vitest';
import { createChannelSchema } from '@/modules/messages/web/dto/message.schemas.js';

describe('createChannelSchema', () => {
  it('trims title and description and bounds their lengths', () => {
    expect(createChannelSchema.parse({ title: '  News  ', description: '  Daily  ' })).toEqual({
      title: 'News',
      description: 'Daily',
    });
    expect(createChannelSchema.parse({ title: 'News' })).toEqual({ title: 'News' });
    expect(() => createChannelSchema.parse({ title: '' })).toThrow();
    expect(() => createChannelSchema.parse({ title: 'x'.repeat(129) })).toThrow();
    expect(() =>
      createChannelSchema.parse({ title: 'News', description: 'x'.repeat(281) }),
    ).toThrow();
  });
});
