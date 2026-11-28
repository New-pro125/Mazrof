import { describe, expect, it } from 'vitest';
import type { UserSummary } from '@/core/users/user-summary.reader.js';
import { ChatRecord, type GroupVisibility } from '@/modules/messages/logic/entities/chat-record.js';
import { ChatView } from '@/modules/messages/logic/entities/chat-view.js';
import { ChatViewPresenter } from '@/modules/messages/web/chat-view.presenter.js';

const ID = '00000000-0000-7000-8000-000000000010';
const PARTICIPANT: UserSummary = {
  id: '00000000-0000-7000-8000-000000000001',
  username: 'owner',
  displayName: 'Owner',
  avatarKey: null,
};

function record(type: 'group' | 'direct', visibility: GroupVisibility): ChatRecord {
  return new ChatRecord(
    ID,
    type,
    type === 'group' ? 'Team' : null,
    type === 'direct' ? `direct:${PARTICIPANT.id}` : null,
    PARTICIPANT.id,
    new Date('2026-11-21T00:00:00.000Z'),
    new Date('2026-11-21T00:00:00.000Z'),
    visibility,
  );
}

describe('group visibility in chat views', () => {
  it('copies visibility from the chat record into the view and presenter', () => {
    const view = new ChatView(record('group', 'public'), [PARTICIPANT], 0);

    expect(view.visibility).toBe('public');
    expect(new ChatViewPresenter().present(view)).toMatchObject({
      id: ID,
      type: 'group',
      visibility: 'public',
    });
  });

  it('hides visibility on direct-chat JSON while keeping it on the domain view', () => {
    const view = new ChatView(record('direct', 'private'), [PARTICIPANT], 0);

    expect(view.visibility).toBe('private');
    expect(new ChatViewPresenter().present(view).visibility).toBeNull();
  });
});
