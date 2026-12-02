import { requireAccessToken } from "@/shared/server/auth";
import { backendFetch, backendFetchEnvelope } from "@/shared/server/http";

import { draftDtoSchema } from "../contract/chat.dto";
import { saveDraftInputSchema } from "../contract/chat.inputs";
import { deleteDraft, getDraft, saveDraft } from "../server/gateway";

jest.mock("server-only", () => ({}), { virtual: true });
jest.mock("@/shared/server/auth", () => ({ requireAccessToken: jest.fn(() => "access-token") }));
jest.mock("@/shared/server/http", () => ({
  backendFetch: jest.fn(),
  backendFetchEnvelope: jest.fn(),
}));

const token = "access-token";
const chatId = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7c";

describe("chat draft gateway", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("parses a draft dto", () => {
    expect(
      draftDtoSchema.safeParse({ body: "hello", updatedAt: "2026-12-01T00:00:00.000Z" }).success,
    ).toBe(true);
  });

  it("rejects an empty draft save input", () => {
    expect(saveDraftInputSchema.safeParse({ chatId, body: "   " }).success).toBe(false);
  });

  it("fetches a draft and returns null when absent", async () => {
    (backendFetch as jest.Mock).mockResolvedValueOnce(null);

    await expect(getDraft(chatId)).resolves.toBeNull();
    expect(backendFetch).toHaveBeenCalledWith(`/api/chats/${chatId}/draft`, {
      cache: "no-store",
      token,
    });

    (backendFetch as jest.Mock).mockResolvedValueOnce({
      body: "unsent",
      updatedAt: "2026-12-01T00:00:00.000Z",
    });
    await expect(getDraft(chatId)).resolves.toEqual({
      body: "unsent",
      updatedAt: "2026-12-01T00:00:00.000Z",
    });
  });

  it("saves a draft with trimmed body", async () => {
    (backendFetch as jest.Mock).mockResolvedValue({
      body: "unsent",
      updatedAt: "2026-12-01T00:00:00.000Z",
    });

    await expect(saveDraft(chatId, "unsent")).resolves.toEqual({
      body: "unsent",
      updatedAt: "2026-12-01T00:00:00.000Z",
    });

    expect(backendFetch).toHaveBeenCalledWith(`/api/chats/${chatId}/draft`, {
      cache: "no-store",
      token,
      method: "PUT",
      body: JSON.stringify({ body: "unsent" }),
    });
  });

  it("deletes a draft through the 204 envelope", async () => {
    (backendFetchEnvelope as jest.Mock).mockResolvedValue({ data: null });

    await expect(deleteDraft(chatId)).resolves.toBeUndefined();
    expect(backendFetchEnvelope).toHaveBeenCalledWith(`/api/chats/${chatId}/draft`, {
      cache: "no-store",
      token,
      method: "DELETE",
    });
  });
});
