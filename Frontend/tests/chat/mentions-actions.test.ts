import {
  listMentionsAction,
  readMentionAction,
  readMentionsAction,
} from "@/features/chat/actions/chats";
import { listMentions, readMention, readMentions } from "@/features/chat/server/commands";

jest.mock("server-only", () => ({}), { virtual: true });
jest.mock("@/features/chat/server/commands", () => ({
  listMentions: jest.fn(),
  readMention: jest.fn(),
  readMentions: jest.fn(),
}));

const MENTION_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a81";
const OTHER_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a82";
const page = { unreadCount: 1, items: [], nextCursor: null };

describe("mention actions", () => {
  beforeEach(() => jest.clearAllMocks());

  it("validates and forwards mention list input", async () => {
    (listMentions as jest.Mock).mockResolvedValue(page);

    await expect(listMentionsAction({ cursor: OTHER_ID, limit: 50 })).resolves.toEqual({
      ok: true,
      data: page,
    });
    expect(listMentions).toHaveBeenCalledWith(OTHER_ID, 50);

    const invalid = await listMentionsAction({ limit: 101 });
    expect(invalid.ok).toBe(false);
    if ("error" in invalid) expect(invalid.error.code).toBe("VALIDATION");
    expect(listMentions).toHaveBeenCalledTimes(1);
  });

  it("validates a single mention id", async () => {
    const read = { id: MENTION_ID, readAt: "2026-12-01T10:01:00.000Z" };
    (readMention as jest.Mock).mockResolvedValue(read);

    await expect(readMentionAction({ mentionId: MENTION_ID })).resolves.toEqual({
      ok: true,
      data: read,
    });
    expect(readMention).toHaveBeenCalledWith(MENTION_ID);

    const invalid = await readMentionAction({ mentionId: "not-a-uuid" });
    expect(invalid.ok).toBe(false);
    if ("error" in invalid) expect(invalid.error.code).toBe("VALIDATION");
    expect(readMention).toHaveBeenCalledTimes(1);
  });

  it("validates bulk mention ids and returns the marked count", async () => {
    (readMentions as jest.Mock).mockResolvedValue(2);

    await expect(readMentionsAction({ mentionIds: [MENTION_ID, OTHER_ID] })).resolves.toEqual({
      ok: true,
      data: 2,
    });
    expect(readMentions).toHaveBeenCalledWith([MENTION_ID, OTHER_ID]);

    for (const mentionIds of [[], ["bad-id"], Array.from({ length: 101 }, () => MENTION_ID)]) {
      const invalid = await readMentionsAction({ mentionIds });
      expect(invalid.ok).toBe(false);
      if ("error" in invalid) expect(invalid.error.code).toBe("VALIDATION");
    }
    expect(readMentions).toHaveBeenCalledTimes(1);
  });
});
