import { describe, expect, it } from 'vitest';
import type { UserSummary } from '@/core/users/user-summary.reader.js';
import { ChatRecord } from '@/modules/messages/logic/entities/chat-record.js';
import { ChatView } from '@/modules/messages/logic/entities/chat-view.js';
import { ChatViewPresenter } from '@/modules/messages/web/chat-view.presenter.js';

const ID = '00000000-0000-7000-8000-000000000010';
const OWNER: UserSummary = {
  id: '00000000-0000-7000-8000-000000000001',
  username: 'owner',
  displayName: 'Owner',
  avatarKey: null,
};

function view(type: 'channel' | 'group', description: string | null): ChatView {
  const record = new ChatRecord(
    ID,
    type,
    'News',
    null,
    OWNER.id,
    new Date('2026-11-22T00:00:00.000Z'),
    new Date('2026-11-22T00:00:00.000Z'),
    type === 'channel' ? 'public' : 'private',
    description,
  );
  return new ChatView(record, [OWNER], 0);
}

describe('channel description in chat views', () => {
  it('exposes the description for channels and null for groups', () => {
    const channel = view('channel', 'Daily updates');
    const group = view('group', null);

    expect(channel.description).toBe('Daily updates');
    expect(new ChatViewPresenter().present(channel)).toMatchObject({
      id: ID,
      type: 'channel',
      visibility: 'public',
      description: 'Daily updates',
    });
    expect(new ChatViewPresenter().present(group).description).toBeNull();
  });
});
