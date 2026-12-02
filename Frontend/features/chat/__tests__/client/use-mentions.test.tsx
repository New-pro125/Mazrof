import { act, renderHook, waitFor } from "@testing-library/react";

import { listMentionsAction, readMentionAction, readMentionsAction } from "../../actions/chats";
import { useMentions } from "../../client/use-mentions";

jest.mock("../../actions/chats", () => ({
  listMentionsAction: jest.fn(),
  readMentionAction: jest.fn(),
  readMentionsAction: jest.fn(),
}));

const CHAT_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7b";
const MESSAGE_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a80";
const MENTION_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a81";
const OTHER_MENTION_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a82";
const READ_MENTION_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a83";
const CURSOR = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a84";
const ACTOR_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7c";

const mention = (id: string, readAt: string | null = null) => ({
  id,
  chatId: CHAT_ID,
  messageId: MESSAGE_ID,
  createdAt: "2026-12-01T10:00:00.000Z",
  readAt,
  mentionedBy: {
    userId: ACTOR_ID,
    username: "alice",
    displayName: "Alice",
    avatarKey: null,
  },
});

describe("useMentions", () => {
  beforeEach(() => jest.clearAllMocks());

  it("loads the first page on mount and exposes its paging state", async () => {
    const page = {
      unreadCount: 2,
      items: [mention(MENTION_ID), mention(OTHER_MENTION_ID)],
      nextCursor: CURSOR,
    };
    (listMentionsAction as jest.Mock).mockResolvedValue({ ok: true, data: page });

    const { result } = renderHook(() => useMentions());

    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(result.current.mentions).toEqual(page.items);
    expect(result.current.unreadCount).toBe(2);
    expect(result.current.nextCursor).toBe(CURSOR);
    expect(listMentionsAction).toHaveBeenCalledWith({ limit: 30 });
  });

  it("appends the next page and de-duplicates rows by mention id", async () => {
    (listMentionsAction as jest.Mock)
      .mockResolvedValueOnce({
        ok: true,
        data: { unreadCount: 2, items: [mention(MENTION_ID)], nextCursor: CURSOR },
      })
      .mockResolvedValueOnce({
        ok: true,
        data: {
          unreadCount: 3,
          items: [mention(MENTION_ID), mention(OTHER_MENTION_ID)],
          nextCursor: null,
        },
      });

    const { result } = renderHook(() => useMentions());
    await waitFor(() => expect(result.current.status).toBe("ready"));

    await act(async () => {
      await result.current.loadMore();
    });

    expect(listMentionsAction).toHaveBeenLastCalledWith({ limit: 30, cursor: CURSOR });
    expect(result.current.mentions.map((item) => item.id)).toEqual([MENTION_ID, OTHER_MENTION_ID]);
    expect(result.current.nextCursor).toBeNull();
  });

  it("marks one mention read and decrements the backend unread count", async () => {
    (listMentionsAction as jest.Mock).mockResolvedValue({
      ok: true,
      data: {
        unreadCount: 2,
        items: [mention(MENTION_ID), mention(OTHER_MENTION_ID)],
        nextCursor: null,
      },
    });
    (readMentionAction as jest.Mock).mockResolvedValue({
      ok: true,
      data: { id: MENTION_ID, readAt: "2026-12-01T10:01:00.000Z" },
    });

    const { result } = renderHook(() => useMentions());
    await waitFor(() => expect(result.current.status).toBe("ready"));

    await act(async () => {
      await result.current.markOneRead(MENTION_ID);
    });

    expect(readMentionAction).toHaveBeenCalledWith({ mentionId: MENTION_ID });
    expect(result.current.mentions[0].readAt).toBe("2026-12-01T10:01:00.000Z");
    expect(result.current.unreadCount).toBe(1);
  });

  it("marks only loaded unread rows and applies the backend marked count", async () => {
    (listMentionsAction as jest.Mock).mockResolvedValue({
      ok: true,
      data: {
        unreadCount: 3,
        items: [
          mention(MENTION_ID),
          mention(OTHER_MENTION_ID),
          mention(READ_MENTION_ID, "2026-12-01T09:00:00.000Z"),
        ],
        nextCursor: null,
      },
    });
    (readMentionsAction as jest.Mock).mockResolvedValue({ ok: true, data: 2 });

    const { result } = renderHook(() => useMentions());
    await waitFor(() => expect(result.current.status).toBe("ready"));

    await act(async () => {
      await result.current.markLoadedRead();
    });

    expect(readMentionsAction).toHaveBeenCalledWith({
      mentionIds: [MENTION_ID, OTHER_MENTION_ID],
    });
    expect(result.current.mentions.every((item) => item.readAt !== null)).toBe(true);
    expect(result.current.unreadCount).toBe(1);
  });

  it("exposes a stable error state when the first page fails", async () => {
    (listMentionsAction as jest.Mock).mockResolvedValue({
      ok: false,
      error: { code: "INTERNAL", message: "Login again" },
    });

    const { result } = renderHook(() => useMentions());

    await waitFor(() => expect(result.current.status).toBe("error"));
    expect(result.current.error).toBe("Login again");
    expect(result.current.mentions).toEqual([]);
  });
});
