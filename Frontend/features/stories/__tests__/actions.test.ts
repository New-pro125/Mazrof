import { AppError, UnauthorizedError } from "@/shared/lib/errors";
import { getAccessToken, requireSession } from "@/shared/server/auth";

import { createStoryAction } from "../actions/create";
import { deleteStoryAction } from "../actions/delete";
import { listStoryFeedAction, listMyStoriesAction } from "../actions/feed";
import { resolveStoryMediaAction } from "../actions/media";
import {
  createStoryCommand,
  deleteStoryCommand,
  listFeedCommand,
  listMyStoriesCommand,
  resolveStoryMediaCommand,
} from "../server/commands";

jest.mock("server-only", () => ({}), { virtual: true });
jest.mock("@/shared/server/auth", () => ({
  requireSession: jest.fn(),
  getAccessToken: jest.fn(),
}));
jest.mock("../server/commands", () => ({
  listFeedCommand: jest.fn(),
  listMyStoriesCommand: jest.fn(),
  createStoryCommand: jest.fn(),
  deleteStoryCommand: jest.fn(),
  resolveStoryMediaCommand: jest.fn(),
}));

const story = {
  id: "s1",
  userId: "u1",
  caption: "Hello",
  mediaKey: null,
  expiresAt: "2026-12-01T00:00:00.000Z",
  createdAt: "2026-11-30T00:00:00.000Z",
};
const feed = [
  { owner: { id: "u1", username: "alice", displayName: null, avatarUrl: null }, stories: [story] },
];
const resolved = {
  objectKey: "media/photo.png",
  downloadUrl: "https://cdn.test/media/photo.png?sig=1",
  contentType: "image/png",
  expiresAt: story.expiresAt,
};

const actions = [
  ["listStoryFeedAction", () => listStoryFeedAction(), listFeedCommand],
  ["listMyStoriesAction", () => listMyStoriesAction(), listMyStoriesCommand],
  ["createStoryAction", () => createStoryAction({ caption: "Hello" }), createStoryCommand],
  ["deleteStoryAction", () => deleteStoryAction({ id: story.id }), deleteStoryCommand],
  [
    "resolveStoryMediaAction",
    () => resolveStoryMediaAction({ objectKey: "media/photo.png" }),
    resolveStoryMediaCommand,
  ],
] as const;

describe("stories actions", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (requireSession as jest.Mock).mockResolvedValue({ id: "u1" });
    (getAccessToken as jest.Mock).mockReturnValue("access-token");
  });

  describe.each(actions)("%s", (_name, invoke, command) => {
    it("returns UNAUTHORIZED when the access token is missing", async () => {
      (getAccessToken as jest.Mock).mockReturnValue(null);

      await expect(invoke()).resolves.toEqual({
        ok: false,
        error: { code: "UNAUTHORIZED", message: "Login again" },
      });
      expect(command).not.toHaveBeenCalled();
    });

    it("maps a rejected session with toActionError", async () => {
      (requireSession as jest.Mock).mockRejectedValue(new UnauthorizedError());

      await expect(invoke()).resolves.toEqual({
        ok: false,
        error: { code: "UNAUTHORIZED", message: "Authentication required" },
      });
      expect(command).not.toHaveBeenCalled();
    });
  });

  it("lists feed groups with the session token", async () => {
    (listFeedCommand as jest.Mock).mockResolvedValue(feed);

    await expect(listStoryFeedAction()).resolves.toEqual({ ok: true, data: feed });
    expect(requireSession).toHaveBeenCalledTimes(1);
    expect(listFeedCommand).toHaveBeenCalledWith("access-token");
  });

  it("lists my stories with the session token", async () => {
    (listMyStoriesCommand as jest.Mock).mockResolvedValue([story]);

    await expect(listMyStoriesAction()).resolves.toEqual({ ok: true, data: [story] });
    expect(listMyStoriesCommand).toHaveBeenCalledWith("access-token");
  });

  it("creates a story from validated input", async () => {
    (createStoryCommand as jest.Mock).mockResolvedValue(story);

    await expect(createStoryAction({ caption: "Hello" })).resolves.toEqual({
      ok: true,
      data: story,
    });
    expect(createStoryCommand).toHaveBeenCalledWith("access-token", { caption: "Hello" });
  });

  it("rejects a create input with neither caption nor media key", async () => {
    const result = await createStoryAction({});

    expect(result.ok).toBe(false);
    if ("error" in result) expect(result.error.code).toBe("VALIDATION");
    expect(requireSession).not.toHaveBeenCalled();
    expect(createStoryCommand).not.toHaveBeenCalled();
  });

  it("deletes an owned story and returns null", async () => {
    (deleteStoryCommand as jest.Mock).mockResolvedValue(undefined);

    await expect(deleteStoryAction({ id: story.id })).resolves.toEqual({ ok: true, data: null });
    expect(deleteStoryCommand).toHaveBeenCalledWith("access-token", { id: story.id });
  });

  it("rejects a delete input with an empty id", async () => {
    const result = await deleteStoryAction({ id: "" });

    expect(result.ok).toBe(false);
    if ("error" in result) expect(result.error.code).toBe("VALIDATION");
    expect(deleteStoryCommand).not.toHaveBeenCalled();
  });

  it("resolves story media from a validated object key", async () => {
    (resolveStoryMediaCommand as jest.Mock).mockResolvedValue(resolved);

    await expect(resolveStoryMediaAction({ objectKey: "media/photo.png" })).resolves.toEqual({
      ok: true,
      data: resolved,
    });
    expect(resolveStoryMediaCommand).toHaveBeenCalledWith("access-token", {
      objectKey: "media/photo.png",
    });
  });

  it("rejects an object key with path traversal", async () => {
    const result = await resolveStoryMediaAction({ objectKey: "media/../secret.png" });

    expect(result.ok).toBe(false);
    if ("error" in result) expect(result.error.code).toBe("VALIDATION");
    expect(resolveStoryMediaCommand).not.toHaveBeenCalled();
  });

  it("maps a missing media object to a NOT_FOUND action error", async () => {
    (resolveStoryMediaCommand as jest.Mock).mockRejectedValue(
      new AppError("NOT_FOUND", "Media object not found", 404),
    );

    await expect(resolveStoryMediaAction({ objectKey: "media/missing.png" })).resolves.toEqual({
      ok: false,
      error: { code: "NOT_FOUND", message: "Media object not found" },
    });
  });
});
