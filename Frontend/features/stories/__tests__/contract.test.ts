import {
  parseMediaDownloadDto,
  parseResolvedStoryMediaDto,
  parseStoryDto,
  parseStoryFeedDto,
  parseStoryListDto,
} from "../contract/dto";
import {
  createStoryInputSchema,
  deleteStoryInputSchema,
  mediaIdInputSchema,
  resolveStoryMediaInputSchema,
  userStoriesInputSchema,
} from "../contract/inputs";

const createdAt = "2026-11-30T00:00:00.000Z";
const expiresAt = "2026-12-01T00:00:00.000Z";

describe("stories contract", () => {
  it("parses feed groups with ISO dates and owner fields", () => {
    const feed = parseStoryFeedDto([
      {
        owner: { id: "u1", username: "alice", displayName: "Alice", avatarUrl: null },
        stories: [
          {
            id: "s1",
            userId: "u1",
            caption: "Hello",
            mediaKey: null,
            expiresAt,
            createdAt,
          },
        ],
      },
    ]);

    expect(feed[0].owner.username).toBe("alice");
    expect(feed[0].stories[0].caption).toBe("Hello");
    expect(feed[0].stories[0].expiresAt).toBe(expiresAt);
  });

  it("keeps nullable owner display fields and the raw avatar key", () => {
    const feed = parseStoryFeedDto([
      {
        owner: {
          id: "u2",
          username: "bob",
          displayName: null,
          avatarUrl: "media/avatar-key",
        },
        stories: [],
      },
    ]);

    expect(feed[0].owner).toEqual({
      id: "u2",
      username: "bob",
      displayName: null,
      avatarUrl: "media/avatar-key",
    });
  });

  it("rejects a feed story whose timestamps are not ISO datetime strings", () => {
    expect(() =>
      parseStoryFeedDto([
        {
          owner: { id: "u1", username: "alice", displayName: null, avatarUrl: null },
          stories: [
            {
              id: "s1",
              userId: "u1",
              caption: "Hello",
              mediaKey: null,
              expiresAt,
              createdAt: "yesterday",
            },
          ],
        },
      ]),
    ).toThrow();
  });

  it("parses a created story with the owner id returned by the backend", () => {
    const story = parseStoryDto({
      id: "s2",
      userId: "u1",
      caption: null,
      mediaKey: "media/photo.png",
      expiresAt,
      createdAt,
    });

    expect(story).toEqual({
      id: "s2",
      userId: "u1",
      caption: null,
      mediaKey: "media/photo.png",
      expiresAt,
      createdAt,
    });
  });

  it("parses a story list with nullable caption and media key", () => {
    const stories = parseStoryListDto([
      {
        id: "s3",
        userId: "u1",
        caption: "Text only",
        mediaKey: null,
        expiresAt,
        createdAt,
      },
    ]);

    expect(stories).toHaveLength(1);
    expect(stories[0].caption).toBe("Text only");
    expect(stories[0].mediaKey).toBeNull();
  });

  it("maps a resolved media response to the viewer shape", () => {
    const resolved = parseResolvedStoryMediaDto({
      objectKey: "media/photo.png",
      status: "ready",
      contentType: "image/png",
      sizeBytes: 123,
      downloadUrl: "https://cdn.test/media/photo.png?sig=1",
      expiresAt,
    });

    expect(resolved).toEqual({
      objectKey: "media/photo.png",
      downloadUrl: "https://cdn.test/media/photo.png?sig=1",
      contentType: "image/png",
      expiresAt,
    });
  });

  it("rejects resolved media that is not ready", () => {
    expect(() =>
      parseResolvedStoryMediaDto({
        objectKey: "media/photo.png",
        status: "pending",
        contentType: "image/png",
        sizeBytes: 123,
        downloadUrl: "https://cdn.test/media/photo.png?sig=1",
        expiresAt,
      }),
    ).toThrow();
  });

  it("parses a ready media download ticket into the domain shape", () => {
    const media = parseMediaDownloadDto({
      mediaId: "media-1",
      status: "ready",
      contentType: "image/png",
      sizeBytes: 123,
      sha256: "a".repeat(64),
      downloadUrl: "https://cdn.test/media/photo.png?sig=1",
      expiresAt,
    });

    expect(media).toEqual({
      mediaId: "media-1",
      contentType: "image/png",
      sizeBytes: 123,
      sha256: "a".repeat(64),
      downloadUrl: "https://cdn.test/media/photo.png?sig=1",
      expiresAt,
    });
  });

  it("keeps a nullable media hash", () => {
    const media = parseMediaDownloadDto({
      mediaId: "media-1",
      status: "ready",
      contentType: "image/png",
      sizeBytes: 123,
      sha256: null,
      downloadUrl: "https://cdn.test/media/photo.png?sig=1",
      expiresAt,
    });

    expect(media.sha256).toBeNull();
  });

  it("rejects a media download ticket that is not ready", () => {
    expect(() =>
      parseMediaDownloadDto({
        mediaId: "media-1",
        status: "pending",
        contentType: "image/png",
        sizeBytes: 123,
        sha256: null,
        downloadUrl: "https://cdn.test/media/photo.png?sig=1",
        expiresAt,
      }),
    ).toThrow();
  });
});

describe("stories inputs", () => {
  it("accepts a caption-only create input and rejects an empty one", () => {
    expect(createStoryInputSchema.parse({ caption: "Hello" })).toEqual({ caption: "Hello" });
    expect(createStoryInputSchema.safeParse({}).success).toBe(false);
    expect(createStoryInputSchema.safeParse({ caption: "" }).success).toBe(false);
  });

  it("accepts a media-only create input with a safe object key", () => {
    expect(createStoryInputSchema.parse({ mediaKey: "media/photo.png" })).toEqual({
      mediaKey: "media/photo.png",
    });
  });

  it("rejects object keys that could traverse paths", () => {
    expect(createStoryInputSchema.safeParse({ mediaKey: "../escape" }).success).toBe(false);
    expect(resolveStoryMediaInputSchema.safeParse({ objectKey: "../escape" }).success).toBe(false);
  });

  it("requires a non-empty story id and object key", () => {
    expect(deleteStoryInputSchema.safeParse({ id: "" }).success).toBe(false);
    expect(resolveStoryMediaInputSchema.safeParse({ objectKey: "" }).success).toBe(false);
  });

  it("requires non-empty media and user ids", () => {
    expect(mediaIdInputSchema.safeParse({ mediaId: "media-1" }).success).toBe(true);
    expect(mediaIdInputSchema.safeParse({ mediaId: "" }).success).toBe(false);
    expect(userStoriesInputSchema.safeParse({ userId: "u1" }).success).toBe(true);
    expect(userStoriesInputSchema.safeParse({ userId: "" }).success).toBe(false);
  });
});
