import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { markReadSchema, messageParamsSchema } from '@/modules/messages/web/dto/message.schemas.js';

describe('message UUID schemas (M9)', () => {
  it('normalizes message route parameters to canonical lowercase UUIDs', () => {
    const id = randomUUID().toUpperCase();

    expect(messageParamsSchema.parse({ chatId: id, messageId: id })).toEqual({
      chatId: id.toLowerCase(),
      messageId: id.toLowerCase(),
    });
  });

  it('normalizes read watermarks to canonical lowercase UUIDs', () => {
    const id = randomUUID().toUpperCase();

    expect(markReadSchema.parse({ messageId: id })).toEqual({ messageId: id.toLowerCase() });
  });
});
