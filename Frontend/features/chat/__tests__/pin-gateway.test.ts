import { requireAccessToken } from "@/shared/server/auth";
import { backendFetch, backendFetchEnvelope } from "@/shared/server/http";

import { pinDtoSchema } from "../contract/chat.dto";
import { pinMessageInputSchema } from "../contract/chat.inputs";
import { listPinnedMessages, pinMessage, unpinMessage } from "../server/gateway";

jest.mock("server-only", () => ({}), { virtual: true });
jest.mock("@/shared/server/auth", () => ({ requireAccessToken: jest.fn(() => "access-token") }));
jest.mock("@/shared/server/http", () => ({
  backendFetch: jest.fn(),
  backendFetchEnvelope: jest.fn(),
}));

const token = "access-token";
const chatId = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7c";
const messageId = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a80";
const pinnedAt = "2026-12-02T10:00:00.000Z";
const expiresAt = "2026-12-09T10:00:00.000Z";

const messageDto = {
  id: messageId,
  chatId,
  senderId: "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7c",
  type: "text" as const,
  body: "Remember this",
  replyToMessageId: null,
  forwardedFromChatId: null,
  forwardedFromMessageId: null,
  forwardedFromTitle: null,
  editedAt: null,
  deletedAt: null,
  createdAt: "2026-12-02T09:59:00.000Z",
  readAt: null,
  pinnedAt,
  pinExpiresAt: expiresAt,
  media: null,
  mentions: [],
};

describe("chat pin gateway", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("validates pin duration and parses a pin record", () => {
    expect(
      pinMessageInputSchema.safeParse({ chatId, messageId, durationSeconds: 59 }).success,
    ).toBe(false);
    expect(
      pinMessageInputSchema.safeParse({ chatId, messageId, durationSeconds: 60 }).success,
    ).toBe(true);
    expect(
      pinMessageInputSchema.safeParse({ chatId, messageId, durationSeconds: 604800 }).success,
    ).toBe(true);
    expect(pinDtoSchema.safeParse({ messageId, pinnedAt, expiresAt }).success).toBe(true);
  });

  it("pins a message with the requested duration", async () => {
    (backendFetch as jest.Mock).mockResolvedValue({ messageId, pinnedAt, expiresAt });

    await expect(pinMessage(chatId, messageId, 3600)).resolves.toEqual({
      messageId,
      pinnedAt,
      expiresAt,
    });
    expect(backendFetch).toHaveBeenCalledWith(`/api/chats/${chatId}/messages/${messageId}/pin`, {
      cache: "no-store",
      token,
      method: "POST",
      body: JSON.stringify({ durationSeconds: 3600 }),
    });
  });

  it("unpins a message through the 204 envelope", async () => {
    (backendFetchEnvelope as jest.Mock).mockResolvedValue({ data: null });

    await expect(unpinMessage(chatId, messageId)).resolves.toBeUndefined();
    expect(backendFetchEnvelope).toHaveBeenCalledWith(
      `/api/chats/${chatId}/messages/${messageId}/pin`,
      {
        cache: "no-store",
        token,
        method: "DELETE",
      },
    );
  });

  it("lists pinned messages as message views with pin fields", async () => {
    (backendFetchEnvelope as jest.Mock).mockResolvedValue({ data: [messageDto] });

    await expect(listPinnedMessages(chatId)).resolves.toEqual([
      expect.objectContaining({ id: messageId, pinnedAt, pinExpiresAt: expiresAt }),
    ]);
    expect(backendFetchEnvelope).toHaveBeenCalledWith(`/api/chats/${chatId}/pins`, {
      cache: "no-store",
      token,
    });
  });
});
