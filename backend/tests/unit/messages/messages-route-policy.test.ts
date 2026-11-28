import { describe, expect, it } from 'vitest';
import {
  type MessagesRoutePolicy,
  messageRoutePolicies,
} from '@/modules/messages/web/routes/messages.router.js';

const policies: Record<string, MessagesRoutePolicy> = messageRoutePolicies;

const expectedPolicies: Record<string, MessagesRoutePolicy> = {
  'chats.joinByInvite': { auth: true, verified: true, limiter: true },
  'chats.createChannel': { auth: true, verified: true, limiter: true },
  'chats.subscribe': { auth: true, verified: true, limiter: true },
  'chats.setVisibility': { auth: true, verified: true, limiter: true },
  'chats.getInvite': { auth: true, verified: true, limiter: false },
  'chats.issueInvite': { auth: true, verified: true, limiter: true },
  'chats.revokeInvite': { auth: true, verified: true, limiter: true },
  'chats.createGroup': { auth: true, verified: true, limiter: true },
  'chats.listGroupMembers': { auth: true, verified: true, limiter: false },
  'chats.searchGroupMembers': { auth: true, verified: true, limiter: false },
  'chats.addGroupMembers': { auth: true, verified: true, limiter: true },
  'chats.removeGroupMember': { auth: true, verified: true, limiter: true },
  'chats.promoteAdmin': { auth: true, verified: true, limiter: true },
  'chats.demoteAdmin': { auth: true, verified: true, limiter: true },
  'chats.leaveGroup': { auth: true, verified: true, limiter: true },
  'chats.deleteGroup': { auth: true, verified: true, limiter: true },
  'chats.listMentions': { auth: true, verified: true, limiter: false },
  'chats.readMention': { auth: true, verified: true, limiter: true },
  'chats.readMentions': { auth: true, verified: true, limiter: true },
  'chats.openDirect': { auth: true, verified: true, limiter: true },
  'chats.listMine': { auth: true, verified: true, limiter: false },
  'chats.openSecret': { auth: true, verified: true, limiter: true },
  'chats.markRead': { auth: true, verified: true, limiter: true },
  'chats.setMute': { auth: true, verified: true, limiter: true },
  'chats.setSelfDestruct': { auth: true, verified: true, limiter: true },
  'chats.saveDraft': { auth: true, verified: true, limiter: true },
  'chats.getDraft': { auth: true, verified: true, limiter: true },
  'chats.deleteDraft': { auth: true, verified: true, limiter: true },
  'messages.pinMessage': { auth: true, verified: true, limiter: true },
  'messages.unpinMessage': { auth: true, verified: true, limiter: true },
  'messages.listPinned': { auth: true, verified: true, limiter: false },
  'chats.sendSecretMessage': { auth: true, verified: true, limiter: true },
  'chats.sendMessage': { auth: true, verified: true, limiter: true },
  'messages.sendMedia': { auth: true, verified: true, limiter: true },
  'messages.uploadMedia': { auth: true, verified: true, limiter: true },
  'chats.listMessages': { auth: true, verified: true, limiter: false },
  'chats.searchMessages': { auth: true, verified: true, limiter: true },
  'chats.editMessage': { auth: true, verified: true, limiter: true },
  'chats.deleteMessage': { auth: true, verified: true, limiter: true },
  'chats.forwardMessage': { auth: true, verified: true, limiter: true },
};

describe('messages route policy (M1)', () => {
  it('records the middleware policy for every documented messages route', () => {
    expect(Object.keys(messageRoutePolicies).sort()).toEqual(Object.keys(expectedPolicies).sort());

    for (const [operationId, policy] of Object.entries(expectedPolicies)) {
      expect(policies[operationId], operationId).toEqual(policy);
    }
  });

  it('keeps rate limiting explicit for every route', () => {
    for (const [operationId, policy] of Object.entries(messageRoutePolicies)) {
      expect(policy).toHaveProperty('auth');
      expect(policy).toHaveProperty('verified');
      expect(policy).toHaveProperty('limiter');
      expect(operationId).toMatch(/^(messages|chats)\./);
    }
  });

  it('records the existing limiter difference between search and history', () => {
    expect(messageRoutePolicies['chats.searchMessages'].limiter).toBe(true);
    expect(messageRoutePolicies['chats.listMessages'].limiter).toBe(false);
  });
});
