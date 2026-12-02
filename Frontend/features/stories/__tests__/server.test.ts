import { ContractError, HttpError } from "@/shared/lib/errors";
import { backendFetch, backendFetchEnvelope, putToExternalUrl } from "@/shared/server/http";

import {
  createMediaStoryCommand,
  createStoryCommand,
  deleteMediaCommand,
  deleteStoryCommand,
  getMediaCommand,
  listFeedCommand,
  listMyStoriesCommand,
  listUserStoriesCommand,
  resolveStoryMediaCommand,
} from "../server/commands";

jest.mock("server-only", () => ({}), { virtual: true });
jest.mock("@/shared/server/http", () => ({
  backendFetch: jest.fn(),
  backendFetchEnvelope: jest.fn(),
  putToExternalUrl: jest.fn(),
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

const downloadDto = {
  mediaId: "media-1",
  status: "ready",
  contentType: "image/png",
  sizeBytes: 123,
  sha256: "a".repeat(64),
  downloadUrl: "https://cdn.test/media/photo.png?sig=1",
  expiresAt,
};

const uploadTicket = {
  mediaId: "media-1",
  objectKey: "stories/u1/media-1.png",
  uploadUrl: "https://storage.test/upload?sig=abc",
  headers: { "x-amz-signature": "sig" },
};

function mediaFile(): File {
  return {
    type: "image/png",
    size: 5,
    arrayBuffer: jest.fn().mockResolvedValue(new Uint8Array([1, 2, 3, 4, 5]).buffer),
  } as unknown as File;
}

describe("stories commands", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (backendFetchEnvelope as jest.Mock).mockResolvedValue({ data: null });
    (putToExternalUrl as jest.Mock).mockResolvedValue(undefined);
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

  it("lists another user's stories from the encoded user route", async () => {
    (backendFetch as jest.Mock).mockResolvedValue([storyDto]);

    const stories = await listUserStoriesCommand(token, "user/with space");

    expect(stories).toEqual([storyDto]);
    expect(backendFetch).toHaveBeenCalledWith("/api/stories/users/user%2Fwith%20space", {
      cache: "no-store",
      token,
    });
  });

  it("fetches a media download ticket by id", async () => {
    (backendFetch as jest.Mock).mockResolvedValue(downloadDto);

    const media = await getMediaCommand(token, "media-1");

    expect(media).toEqual({
      mediaId: downloadDto.mediaId,
      contentType: downloadDto.contentType,
      sizeBytes: downloadDto.sizeBytes,
      sha256: downloadDto.sha256,
      downloadUrl: downloadDto.downloadUrl,
      expiresAt: downloadDto.expiresAt,
    });
    expect(backendFetch).toHaveBeenCalledWith("/api/media/media-1", {
      cache: "no-store",
      token,
    });
  });

  it("deletes a media object through the 204 envelope", async () => {
    await expect(deleteMediaCommand(token, "media-1")).resolves.toBeUndefined();

    expect(backendFetchEnvelope).toHaveBeenCalledWith("/api/media/media-1", {
      cache: "no-store",
      method: "DELETE",
      token,
    });
  });

  it("removes the finalized upload when creating the story fails", async () => {
    (backendFetch as jest.Mock).mockImplementation(async (path: string) => {
      if (path === "/api/media/uploads") return uploadTicket;
      if (path === "/api/stories") throw new HttpError("HTTP_ERROR", "Story create failed", 500);
      throw new Error(`Unexpected backend path: ${path}`);
    });

    await expect(
      createMediaStoryCommand(token, { file: mediaFile(), caption: "Hello" }),
    ).rejects.toEqual(new HttpError("HTTP_ERROR", "Story create failed", 500));

    expect(backendFetchEnvelope).toHaveBeenCalledWith("/api/media/media-1", {
      cache: "no-store",
      method: "DELETE",
      token,
    });
  });

  it("keeps the original create error when media cleanup also fails", async () => {
    (backendFetch as jest.Mock).mockImplementation(async (path: string) => {
      if (path === "/api/media/uploads") return uploadTicket;
      if (path === "/api/stories") throw new HttpError("HTTP_ERROR", "Story create failed", 500);
      throw new Error(`Unexpected backend path: ${path}`);
    });
    (backendFetchEnvelope as jest.Mock).mockImplementation(async (path: string) => {
      if (path === "/api/media/media-1") {
        throw new HttpError("HTTP_ERROR", "Cleanup failed", 503);
      }
      return { data: null };
    });

    await expect(
      createMediaStoryCommand(token, { file: mediaFile(), caption: "Hello" }),
    ).rejects.toEqual(new HttpError("HTTP_ERROR", "Story create failed", 500));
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
