import { act, configure, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useRouter } from "next/navigation";

import { listStoryFeedAction } from "../actions/feed";
import { resolveStoryMediaAction } from "../actions/media";
import type { ResolvedStoryMedia, Story, StoryFeedGroup, StoryOwner } from "../domain/stories";
import { StoryViewerPage } from "../ui/containers/story-viewer-page";

jest.mock("next/navigation", () => ({ useRouter: jest.fn() }));
jest.mock("../actions/feed", () => ({ listStoryFeedAction: jest.fn() }));
jest.mock("../actions/media", () => ({ resolveStoryMediaAction: jest.fn() }));

configure({ testIdAttribute: "data-test" });

const push = jest.fn();
const NOW = new Date("2026-11-30T12:00:00.000Z");
const owner: StoryOwner = {
  id: "alice",
  username: "alice",
  displayName: "Alice",
  avatarUrl: null,
};
const otherOwner: StoryOwner = {
  id: "bob",
  username: "bob",
  displayName: null,
  avatarUrl: null,
};

function makeStory(id: string, overrides: Partial<Story> = {}): Story {
  return {
    id,
    userId: owner.id,
    caption: null,
    mediaKey: null,
    expiresAt: "2026-12-01T11:00:00.000Z",
    createdAt: "2026-11-30T10:00:00.000Z",
    ...overrides,
  };
}

function makeGroup(stories: Story[], storyOwner: StoryOwner = owner): StoryFeedGroup {
  return { owner: storyOwner, stories };
}

function resolvedMedia(objectKey: string): ResolvedStoryMedia {
  return {
    objectKey,
    downloadUrl: `https://cdn.test/${objectKey}`,
    contentType: objectKey.endsWith(".mp4") ? "video/mp4" : "image/jpeg",
    expiresAt: "2026-11-30T13:00:00.000Z",
  };
}

let reducedMotion = false;

beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers();
  jest.setSystemTime(NOW);
  reducedMotion = false;

  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    writable: true,
    value: jest.fn().mockImplementation((query: string) => ({
      matches: reducedMotion && query.includes("prefers-reduced-motion"),
      media: query,
      onchange: null,
      addEventListener: jest.fn(),
      removeEventListener: jest.fn(),
      addListener: jest.fn(),
      removeListener: jest.fn(),
      dispatchEvent: jest.fn(),
    })),
  });

  (useRouter as jest.Mock).mockReturnValue({ push });
  (resolveStoryMediaAction as jest.Mock).mockImplementation(
    async ({ objectKey }: { objectKey: string }) => ({
      ok: true,
      data: resolvedMedia(objectKey),
    }),
  );
});

afterEach(() => {
  jest.useRealTimers();
});

function mockFeed(groups: StoryFeedGroup[]) {
  (listStoryFeedAction as jest.Mock).mockResolvedValue({ ok: true, data: groups });
}

function renderViewer(ownerId: string | null = "alice") {
  return render(<StoryViewerPage ownerId={ownerId} />);
}

describe("StoryViewerPage", () => {
  it("deep-links the viewer to the owner from the route param", async () => {
    mockFeed([
      makeGroup([makeStory("s1", { caption: "First" })]),
      makeGroup([makeStory("s2", { caption: "Bob" })], otherOwner),
    ]);

    renderViewer("alice");

    expect(await screen.findByTestId("story-viewer")).toBeInTheDocument();
    expect(screen.getByText("First")).toBeInTheDocument();
    expect(screen.getByText("Alice")).toBeInTheDocument();
    expect(screen.queryByText("Bob")).not.toBeInTheDocument();
    expect(listStoryFeedAction).toHaveBeenCalledTimes(1);
  });

  it("moves to the next and previous story with the visible controls", async () => {
    mockFeed([
      makeGroup([makeStory("s1", { caption: "First" }), makeStory("s2", { caption: "Second" })]),
    ]);
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });

    renderViewer();
    await screen.findByText("First");

    await user.click(screen.getByRole("button", { name: /next story/i }));
    expect(await screen.findByText("Second")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /previous story/i }));
    expect(await screen.findByText("First")).toBeInTheDocument();
  });

  it("supports arrow-key navigation and closes with Escape", async () => {
    mockFeed([
      makeGroup([makeStory("s1", { caption: "First" }), makeStory("s2", { caption: "Second" })]),
    ]);
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });

    renderViewer();
    await screen.findByText("First");

    await user.keyboard("{ArrowRight}");
    expect(await screen.findByText("Second")).toBeInTheDocument();

    await user.keyboard("{ArrowLeft}");
    expect(await screen.findByText("First")).toBeInTheDocument();

    await user.keyboard("{Escape}");
    expect(push).toHaveBeenCalledWith("/stories");
  });

  it("auto-advances an image story after the timer", async () => {
    mockFeed([
      makeGroup([
        makeStory("s1", { caption: "First", mediaKey: "stories/a.jpg" }),
        makeStory("s2", { caption: "Second" }),
      ]),
    ]);

    renderViewer();
    expect(await screen.findByRole("img", { name: "First" })).toBeInTheDocument();

    act(() => {
      jest.advanceTimersByTime(5100);
    });

    expect(await screen.findByText("Second")).toBeInTheDocument();
    expect(resolveStoryMediaAction).toHaveBeenCalledWith({ objectKey: "stories/a.jpg" });
  });

  it("advances a video story when playback ends", async () => {
    mockFeed([
      makeGroup([
        makeStory("s1", { caption: "Clip", mediaKey: "stories/a.mp4" }),
        makeStory("s2", { caption: "Second" }),
      ]),
    ]);

    renderViewer();
    const video = await screen.findByTestId("story-video");
    expect(video).toHaveAttribute("src", "https://cdn.test/stories/a.mp4");

    fireEvent.ended(video);

    expect(await screen.findByText("Second")).toBeInTheDocument();
  });

  it("shows a safe fallback when story media cannot be resolved", async () => {
    (resolveStoryMediaAction as jest.Mock).mockResolvedValue({
      ok: false,
      error: { code: "HTTP_ERROR", message: "S3 secret signing failed" },
    });
    mockFeed([makeGroup([makeStory("s1", { caption: "Broken", mediaKey: "stories/bad.jpg" })])]);

    renderViewer();

    const fallback = await screen.findByTestId("story-media-error");
    expect(fallback).toHaveTextContent(/could not be loaded/i);
    expect(screen.queryByText(/S3 secret signing failed/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /retry/i })).toBeInTheDocument();
  });

  it("turns a malformed media result into a retryable error", async () => {
    (resolveStoryMediaAction as jest.Mock).mockResolvedValue({ ok: false });
    mockFeed([makeGroup([makeStory("s1", { caption: "Broken", mediaKey: "stories/bad.jpg" })])]);

    renderViewer();

    const fallback = await screen.findByTestId("story-media-error");
    expect(fallback).toHaveTextContent(/could not be loaded/i);
    expect(screen.getByRole("button", { name: /retry/i })).toBeInTheDocument();
  });

  it("does not leak raw unauthorized errors and offers a safe message", async () => {
    (resolveStoryMediaAction as jest.Mock).mockResolvedValue({
      ok: false,
      error: { code: "UNAUTHORIZED", message: "Bearer token abc123 expired" },
    });
    mockFeed([makeGroup([makeStory("s1", { mediaKey: "stories/private.jpg" })])]);

    renderViewer();

    expect(await screen.findByTestId("story-media-error")).toHaveTextContent(/sign in again/i);
    expect(screen.queryByText(/abc123/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /retry/i })).not.toBeInTheDocument();
  });

  it("removes a deleted story from the sequence and continues", async () => {
    (resolveStoryMediaAction as jest.Mock).mockImplementation(
      async ({ objectKey }: { objectKey: string }) => {
        if (objectKey === "stories/gone.jpg") {
          return { ok: false, error: { code: "NOT_FOUND", message: "Media not found" } };
        }
        return { ok: true, data: resolvedMedia(objectKey) };
      },
    );
    mockFeed([
      makeGroup([
        makeStory("s1", { caption: "Gone", mediaKey: "stories/gone.jpg" }),
        makeStory("s2", { caption: "Second" }),
      ]),
    ]);

    renderViewer();

    expect(await screen.findByText("Second")).toBeInTheDocument();
    expect(screen.queryByTestId("story-media-error")).not.toBeInTheDocument();
  });

  it("closes when the current story expires and nothing remains", async () => {
    mockFeed([
      makeGroup([
        makeStory("s1", {
          caption: "Short lived",
          expiresAt: new Date(NOW.getTime() + 1000).toISOString(),
        }),
      ]),
    ]);

    renderViewer();
    await screen.findByText("Short lived");

    act(() => {
      jest.advanceTimersByTime(1100);
    });

    expect(push).toHaveBeenCalledWith("/stories");
  });

  it("advances cleanly when the current story expires with stories remaining", async () => {
    mockFeed([
      makeGroup([
        makeStory("s1", {
          caption: "Short lived",
          expiresAt: new Date(NOW.getTime() + 1000).toISOString(),
        }),
        makeStory("s2", { caption: "Still here" }),
      ]),
    ]);

    renderViewer();
    await screen.findByText("Short lived");

    act(() => {
      jest.advanceTimersByTime(1100);
    });

    expect(await screen.findByText("Still here")).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
  });

  it("re-resolves cached media after its signed URL expires", async () => {
    let calls = 0;
    (resolveStoryMediaAction as jest.Mock).mockImplementation(
      async ({ objectKey }: { objectKey: string }) => {
        calls += 1;
        return {
          ok: true,
          data: {
            objectKey,
            downloadUrl: `https://cdn.test/${objectKey}?v=${calls}`,
            contentType: "image/jpeg",
            expiresAt:
              calls === 1
                ? new Date(NOW.getTime() - 1000).toISOString()
                : "2026-11-30T13:00:00.000Z",
          },
        };
      },
    );
    mockFeed([
      makeGroup([
        makeStory("s1", { caption: "First", mediaKey: "stories/a.jpg" }),
        makeStory("s2", { caption: "Second" }),
      ]),
    ]);
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });

    renderViewer();
    expect(await screen.findByRole("img", { name: "First" })).toHaveAttribute(
      "src",
      "https://cdn.test/stories/a.jpg?v=1",
    );

    await user.click(screen.getByRole("button", { name: /next story/i }));
    await screen.findByText("Second");
    await user.click(screen.getByRole("button", { name: /previous story/i }));

    expect(await screen.findByRole("img", { name: "First" })).toHaveAttribute(
      "src",
      "https://cdn.test/stories/a.jpg?v=2",
    );
    expect(resolveStoryMediaAction).toHaveBeenCalledTimes(2);
  });

  it("re-resolves media once when the element fails, then shows a safe fallback", async () => {
    let calls = 0;
    (resolveStoryMediaAction as jest.Mock).mockImplementation(
      async ({ objectKey }: { objectKey: string }) => {
        calls += 1;
        return {
          ok: true,
          data: {
            objectKey,
            downloadUrl: `https://cdn.test/${objectKey}?v=${calls}`,
            contentType: "image/jpeg",
            expiresAt: "2026-11-30T13:00:00.000Z",
          },
        };
      },
    );
    mockFeed([makeGroup([makeStory("s1", { caption: "Broken", mediaKey: "stories/a.jpg" })])]);

    renderViewer();
    const firstImage = await screen.findByRole("img", { name: "Broken" });
    expect(firstImage).toHaveAttribute("src", "https://cdn.test/stories/a.jpg?v=1");

    fireEvent.error(firstImage);

    const retriedImage = await screen.findByRole("img", { name: "Broken" });
    expect(retriedImage).toHaveAttribute("src", "https://cdn.test/stories/a.jpg?v=2");
    expect(resolveStoryMediaAction).toHaveBeenCalledTimes(2);

    fireEvent.error(retriedImage);

    expect(await screen.findByTestId("story-media-error")).toHaveTextContent(
      /could not be loaded/i,
    );
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });

  it("gives manual retry a fresh element retry budget after repeated element errors", async () => {
    let calls = 0;
    (resolveStoryMediaAction as jest.Mock).mockImplementation(
      async ({ objectKey }: { objectKey: string }) => {
        calls += 1;
        return {
          ok: true,
          data: {
            objectKey,
            downloadUrl: `https://cdn.test/${objectKey}?v=${calls}`,
            contentType: "image/jpeg",
            expiresAt: "2026-11-30T13:00:00.000Z",
          },
        };
      },
    );
    mockFeed([makeGroup([makeStory("s1", { caption: "Flaky", mediaKey: "stories/a.jpg" })])]);
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });

    renderViewer();
    const firstImage = await screen.findByRole("img", { name: "Flaky" });
    expect(firstImage).toHaveAttribute("src", "https://cdn.test/stories/a.jpg?v=1");

    fireEvent.error(firstImage);
    const secondImage = await screen.findByRole("img", { name: "Flaky" });
    expect(secondImage).toHaveAttribute("src", "https://cdn.test/stories/a.jpg?v=2");

    fireEvent.error(secondImage);
    expect(await screen.findByTestId("story-media-error")).toHaveTextContent(
      /could not be loaded/i,
    );

    await user.click(screen.getByRole("button", { name: /retry/i }));
    const thirdImage = await screen.findByRole("img", { name: "Flaky" });
    expect(thirdImage).toHaveAttribute("src", "https://cdn.test/stories/a.jpg?v=3");

    fireEvent.error(thirdImage);

    expect(await screen.findByRole("img", { name: "Flaky" })).toHaveAttribute(
      "src",
      "https://cdn.test/stories/a.jpg?v=4",
    );
    expect(screen.queryByTestId("story-media-error")).not.toBeInTheDocument();
    expect(resolveStoryMediaAction).toHaveBeenCalledTimes(4);
  });

  it("skips stories that are already expired when the viewer opens", async () => {
    mockFeed([
      makeGroup([
        makeStory("old", {
          caption: "Expired",
          expiresAt: new Date(NOW.getTime() - 60_000).toISOString(),
        }),
        makeStory("active", { caption: "Active" }),
      ]),
    ]);

    renderViewer();

    expect(await screen.findByText("Active")).toBeInTheDocument();
    expect(screen.queryByText("Expired")).not.toBeInTheDocument();
  });

  it("does not auto-advance images when reduced motion is requested", async () => {
    reducedMotion = true;
    mockFeed([
      makeGroup([
        makeStory("s1", { caption: "First", mediaKey: "stories/a.jpg" }),
        makeStory("s2", { caption: "Second" }),
      ]),
    ]);

    renderViewer();
    expect(await screen.findByRole("img", { name: "First" })).toBeInTheDocument();

    act(() => {
      jest.advanceTimersByTime(6000);
    });

    expect(screen.queryByText("Second")).not.toBeInTheDocument();
    expect(screen.getByRole("img", { name: "First" })).toBeInTheDocument();
  });

  it("renders text-only stories without resolving media", async () => {
    mockFeed([makeGroup([makeStory("s1", { caption: "Just words" })])]);

    renderViewer();

    expect(await screen.findByTestId("story-text")).toHaveTextContent("Just words");
    expect(resolveStoryMediaAction).not.toHaveBeenCalled();
  });

  it("shows a clear empty state when the owner has no active stories", async () => {
    mockFeed([
      makeGroup([makeStory("old", { expiresAt: new Date(NOW.getTime() - 60_000).toISOString() })]),
    ]);

    renderViewer();

    expect(await screen.findByTestId("story-viewer-empty")).toHaveTextContent(/no stories/i);
    expect(screen.getByRole("button", { name: /back to stories/i })).toBeInTheDocument();
  });

  it("prompts the user to pick an owner when the deep link is missing", async () => {
    renderViewer(null);

    expect(await screen.findByTestId("story-viewer-missing-owner")).toBeInTheDocument();
    expect(listStoryFeedAction).not.toHaveBeenCalled();
  });
});
