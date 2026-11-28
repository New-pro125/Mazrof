import { describe, expect, it } from 'vitest';
import { NotificationMuteService } from '@/modules/messages/logic/notification-mute.service.js';
import { NotificationRecipientService } from '@/modules/messages/logic/notification-recipient.service.js';

const now = new Date('2026-11-24T10:00:00.000Z');

describe('notification readers', () => {
  it('lists active members only', async () => {
    const members = {
      listByChat: async () => [
        { userId: 'a', leftAt: null },
        { userId: 'b', leftAt: new Date('2026-11-01T00:00:00.000Z') },
      ],
    };
    const service = new NotificationRecipientService(members as never);

    expect(await service.listActiveUserIds('chat1')).toEqual(['a']);
  });

  it('uses MuteState for active and expired mutes', async () => {
    const members = {
      find: async (_chatId: string, userId: string) => ({
        userId,
        mutedAt:
          userId === 'permanent'
            ? now
            : userId === 'expired'
              ? new Date('2026-11-01T00:00:00.000Z')
              : null,
        mutedUntil:
          userId === 'permanent'
            ? null
            : userId === 'expired'
              ? new Date('2026-11-02T00:00:00.000Z')
              : null,
      }),
    };
    const service = new NotificationMuteService(members as never);

    expect(await service.isMuted('permanent', 'chat1', now)).toBe(true);
    expect(await service.isMuted('expired', 'chat1', now)).toBe(false);
    expect(await service.isMuted('clear', 'chat1', now)).toBe(false);
  });
});
