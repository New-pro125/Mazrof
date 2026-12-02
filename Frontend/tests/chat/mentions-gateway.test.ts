import { fetchMentions, postReadMention, postReadMentions } from "@/features/chat/server/gateway";
import { ContractError } from "@/shared/lib/errors";
import { backendFetch, backendFetchEnvelope } from "@/shared/server/http";

jest.mock("server-only", () => ({}), { virtual: true });
jest.mock("@/shared/server/http", () => ({
  backendFetch: jest.fn(),
  backendFetchEnvelope: jest.fn(),
}));
jest.mock("@/shared/server/auth", () => ({ requireAccessToken: jest.fn(() => "access") }));

const CHAT_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7b";
const MESSAGE_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a80";
const MENTION_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a81";
const CURSOR = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a82";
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
    avatarKey: "avatar.png",
  },
};

describe("mention gateway", () => {
  beforeEach(() => jest.clearAllMocks());

  it("lists mentions with a no-store policy, bearer token, cursor, and domain mapping", async () => {
    (backendFetchEnvelope as jest.Mock).mockResolvedValueOnce({
      data: { unreadCount: 3, mentions: [mentionDto] },
      meta: { pagination: { nextCursor: CURSOR } },
    });

    await expect(fetchMentions(CURSOR)).resolves.toEqual({
      unreadCount: 3,
      items: [
        {
          id: MENTION_ID,
          chatId: CHAT_ID,
          messageId: MESSAGE_ID,
          createdAt: mentionDto.createdAt,
          readAt: null,
          mentionedBy: mentionDto.mentionedBy,
        },
      ],
      nextCursor: CURSOR,
    });
    expect(backendFetchEnvelope).toHaveBeenCalledWith(
      `/api/chats/mentions?limit=30&cursor=${CURSOR}`,
      { cache: "no-store", token: "access" },
    );
  });

  it("treats missing mention pagination as a terminal page", async () => {
    (backendFetchEnvelope as jest.Mock).mockResolvedValueOnce({
      data: { unreadCount: 0, mentions: [] },
    });

    await expect(fetchMentions()).resolves.toEqual({
      unreadCount: 0,
      items: [],
      nextCursor: null,
    });
    expect(backendFetchEnvelope).toHaveBeenCalledWith("/api/chats/mentions?limit=30", {
      cache: "no-store",
      token: "access",
    });
  });

  it("rejects a malformed mention page", async () => {
    (backendFetchEnvelope as jest.Mock).mockResolvedValueOnce({
      data: { unreadCount: -1, mentions: [] },
      meta: { pagination: { nextCursor: null } },
    });

    await expect(fetchMentions()).rejects.toBeInstanceOf(ContractError);
  });

  it("posts a single mention read with the exact path and body-free request", async () => {
    const readAt = "2026-12-01T10:01:00.000Z";
    (backendFetch as jest.Mock).mockResolvedValueOnce({ id: MENTION_ID, readAt });

    await expect(postReadMention(MENTION_ID)).resolves.toEqual({ id: MENTION_ID, readAt });
    expect(backendFetch).toHaveBeenCalledWith(`/api/chats/mentions/${MENTION_ID}/read`, {
      cache: "no-store",
      token: "access",
      method: "POST",
    });
  });

  it("posts a bulk mention read and returns the marked count", async () => {
    (backendFetch as jest.Mock).mockResolvedValueOnce({ marked: 2 });

    await expect(postReadMentions([MENTION_ID, CURSOR])).resolves.toBe(2);
    expect(backendFetch).toHaveBeenCalledWith("/api/chats/mentions/read", {
      cache: "no-store",
      token: "access",
      method: "POST",
      body: JSON.stringify({ mentionIds: [MENTION_ID, CURSOR] }),
    });
  });

  it("rejects a malformed mention read response", async () => {
    (backendFetch as jest.Mock).mockResolvedValueOnce({ id: MENTION_ID, readAt: 42 });

    await expect(postReadMention(MENTION_ID)).rejects.toBeInstanceOf(ContractError);
  });
});
