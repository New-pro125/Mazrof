import {
  mentionInboxDtoSchema,
  mentionMarkReadDtoSchema,
  mentionReadDtoSchema,
} from "@/features/chat/contract/chat.dto";
import {
  listMentionsInputSchema,
  readMentionInputSchema,
  readMentionsInputSchema,
} from "@/features/chat/contract/chat.inputs";
import { toMentionInboxItem } from "@/features/chat/contract/chat.mapper";

const CHAT_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7b";
const MESSAGE_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a80";
const MENTION_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a81";
const ACTOR_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7c";

const mentionDto = {
  id: MENTION_ID,
  chatId: CHAT_ID,
  messageId: MESSAGE_ID,
  createdAt: "2026-12-01T10:00:00.000Z",
  readAt: null,
  mentionedBy: {
    userId: ACTOR_ID,
    username: "alice",
    displayName: "Alice",
    avatarKey: null,
  },
  ignoredBackendField: "not-domain",
};

describe("mention contract", () => {
  it("parses the mention inbox envelope and maps rows to domain items", () => {
    const parsed = mentionInboxDtoSchema.parse({
      unreadCount: 1,
      mentions: [mentionDto],
    });

    expect(parsed.mentions).toHaveLength(1);
    expect(toMentionInboxItem(parsed.mentions[0])).toEqual({
      id: MENTION_ID,
      chatId: CHAT_ID,
      messageId: MESSAGE_ID,
      createdAt: mentionDto.createdAt,
      readAt: null,
      mentionedBy: {
        userId: ACTOR_ID,
        username: "alice",
        displayName: "Alice",
        avatarKey: null,
      },
    });
  });

  it("parses read-one and read-many response envelopes", () => {
    expect(
      mentionReadDtoSchema.parse({ id: MENTION_ID, readAt: "2026-12-01T10:01:00.000Z" }),
    ).toEqual({ id: MENTION_ID, readAt: "2026-12-01T10:01:00.000Z" });
    expect(mentionMarkReadDtoSchema.parse({ marked: 2 })).toEqual({ marked: 2 });
    expect(() => mentionMarkReadDtoSchema.parse({ marked: -1 })).toThrow();
  });

  it("accepts valid list/read inputs and rejects out-of-range values", () => {
    expect(listMentionsInputSchema.parse({})).toEqual({ limit: 30 });
    expect(listMentionsInputSchema.parse({ cursor: MENTION_ID })).toEqual({
      limit: 30,
      cursor: MENTION_ID,
    });
    expect(readMentionInputSchema.parse({ mentionId: MENTION_ID })).toEqual({
      mentionId: MENTION_ID,
    });
    expect(readMentionsInputSchema.parse({ mentionIds: [MENTION_ID] })).toEqual({
      mentionIds: [MENTION_ID],
    });

    expect(() => listMentionsInputSchema.parse({ limit: 0 })).toThrow();
    expect(() => listMentionsInputSchema.parse({ limit: 101 })).toThrow();
    expect(() => listMentionsInputSchema.parse({ cursor: "bad" })).toThrow();
    expect(() => readMentionsInputSchema.parse({ mentionIds: [] })).toThrow();
  });
});
