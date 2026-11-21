import { describe, expect, it } from 'vitest';
import {
  chatParamsSchema,
  groupMemberRefSchema,
  memberParamsSchema,
} from '@/modules/messages/web/dto/message.schemas.js';

const CHAT_ID = 'aaaaaaaa-0000-7000-8000-000000000001';
const USER_ID = 'bbbbbbbb-0000-7000-8000-000000000002';

describe('group UUID input schemas', () => {
  it('canonicalizes uppercase chat and member route parameters', () => {
    expect(chatParamsSchema.parse({ chatId: CHAT_ID.toUpperCase() })).toEqual({
      chatId: CHAT_ID,
    });
    expect(
      memberParamsSchema.parse({
        chatId: CHAT_ID.toUpperCase(),
        userId: USER_ID.toUpperCase(),
      }),
    ).toEqual({ chatId: CHAT_ID, userId: USER_ID });
  });

  it('canonicalizes uppercase UUID member references without changing handles', () => {
    expect(groupMemberRefSchema.parse(USER_ID.toUpperCase())).toBe(USER_ID);
    expect(groupMemberRefSchema.parse(' @Bobby ')).toBe('@Bobby');
  });
});
