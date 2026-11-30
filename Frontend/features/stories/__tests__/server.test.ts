import { ContractError } from "@/shared/lib/errors";
import { backendFetch, backendFetchEnvelope } from "@/shared/server/http";

import {
  createStoryCommand,
  deleteStoryCommand,
  listFeedCommand,
  listMyStoriesCommand,
  resolveStoryMediaCommand,
} from "../server/commands";

jest.mock("server-only", () => ({}), { virtual: true });
jest.mock("@/shared/server/http", () => ({
  backendFetch: jest.fn(),
  backendFetchEnvelope: jest.fn(),
}));

const token = "access-token";
const createdAt = "2026-11-30T00:00:00.000Z";
const expiresAt = "2026-12-01T00:00:00.000Z";

const storyDto = {
  id: "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7c",
  userId: "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7b",
  caption: "Hello",
  mediaKey: null,
  expiresAt,
  createdAt,
};

const feedDto = [
  {
    owner: {
      id: storyDto.userId,
      username: "alice",
      displayName: "Alice",
      avatarUrl: null,
    },
    stories: [storyDto],
  },
];

const resolvedDto = {
  objectKey: "media/photo.png",
  status: "ready",
  contentType: "image/png",
  sizeBytes: 123,
  downloadUrl: "https://cdn.test/media/photo.png?sig=1",
  expiresAt,
};

describe("stories commands", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (backendFetchEnvelope as jest.Mock).mockResolvedValue({ data: null });
  });

  it("lists the feed from /api/stories/feed with no-store and the bearer token", async () => {
    (backendFetch as jest.Mock).mockResolvedValue(feedDto);

    const feed = await listFeedCommand(token);

    expect(feed[0].owner.username).toBe("alice");
    expect(feed[0].stories[0]).toEqual(storyDto);
    expect(backendFetch).toHaveBeenCalledWith("/api/stories/feed", {
      cache: "no-store",
      token,
    });
  });

  it("lists my stories from /api/stories with no-store and the bearer token", async () => {
    (backendFetch as jest.Mock).mockResolvedValue([storyDto]);

    const stories = await listMyStoriesCommand(token);

    expect(stories).toEqual([storyDto]);
    expect(backendFetch).toHaveBeenCalledWith("/api/stories", {
      cache: "no-store",
      token,
    });
  });

  it("creates a story with a JSON POST body and maps the response to the domain", async () => {
    (backendFetch as jest.Mock).mockResolvedValue(storyDto);
    const input = { caption: "Hello", mediaKey: "media/photo.png" };

    const story = await createStoryCommand(token, input);

    expect(story).toEqual(storyDto);
    expect(backendFetch).toHaveBeenCalledWith("/api/stories", {
      cache: "no-store",
      method: "POST",
      token,
      body: JSON.stringify(input),
    });
  });

  it("deletes an owned story through the 204 envelope without parsing a body", async () => {
    await expect(deleteStoryCommand(token, { id: storyDto.id })).resolves.toBeUndefined();

    expect(backendFetchEnvelope).toHaveBeenCalledWith(`/api/stories/${storyDto.id}`, {
      cache: "no-store",
      method: "DELETE",
      token,
    });
    expect(backendFetch).not.toHaveBeenCalled();
  });

  it("resolves a ready object key through /api/media/resolve for the viewer", async () => {
    (backendFetch as jest.Mock).mockResolvedValue(resolvedDto);

    const resolved = await resolveStoryMediaCommand(token, { objectKey: resolvedDto.objectKey });

    expect(resolved).toEqual({
      objectKey: resolvedDto.objectKey,
      downloadUrl: resolvedDto.downloadUrl,
      contentType: resolvedDto.contentType,
      expiresAt: resolvedDto.expiresAt,
    });
    expect(backendFetch).toHaveBeenCalledWith("/api/media/resolve", {
      cache: "no-store",
      method: "POST",
      token,
      body: JSON.stringify({ objectKey: resolvedDto.objectKey }),
    });
  });

  it("throws a ContractError when the backend returns a malformed feed", async () => {
    (backendFetch as jest.Mock).mockResolvedValue([{ owner: { id: "u1" }, stories: [] }]);

    await expect(listFeedCommand(token)).rejects.toBeInstanceOf(ContractError);
  });

  it("throws a ContractError when a story response is malformed", async () => {
    (backendFetch as jest.Mock).mockResolvedValue({ id: storyDto.id, caption: "Hello" });

    await expect(createStoryCommand(token, { caption: "Hello" })).rejects.toBeInstanceOf(
      ContractError,
    );
  });
});
