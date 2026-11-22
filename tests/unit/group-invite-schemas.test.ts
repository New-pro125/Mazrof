import { describe, expect, it } from 'vitest';
import {
  inviteTokenParamsSchema,
  setGroupVisibilitySchema,
} from '@/modules/messages/web/dto/message.schemas.js';

describe('group invite request schemas', () => {
  it('accepts only private and public visibility', () => {
    expect(setGroupVisibilitySchema.parse({ visibility: 'private' })).toEqual({
      visibility: 'private',
    });
    expect(setGroupVisibilitySchema.parse({ visibility: 'public' })).toEqual({
      visibility: 'public',
    });
    expect(() => setGroupVisibilitySchema.parse({ visibility: 'hidden' })).toThrow();
  });

  it('accepts a bounded non-empty invite token path value', () => {
    expect(inviteTokenParamsSchema.parse({ token: 'abc_DEF-123' })).toEqual({
      token: 'abc_DEF-123',
    });
    expect(() => inviteTokenParamsSchema.parse({ token: '' })).toThrow();
    expect(() => inviteTokenParamsSchema.parse({ token: 'x'.repeat(129) })).toThrow();
  });
});
