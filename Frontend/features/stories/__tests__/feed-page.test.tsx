import { configure, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useRouter } from "next/navigation";

import { useSession } from "@/shared/client/session";

import { listStoryFeedAction, listMyStoriesAction } from "../actions/feed";
import type { Story, StoryFeedGroup } from "../domain/stories";
import { StoriesFeedPage } from "../ui/containers/stories-feed-page";

configure({ testIdAttribute: "data-test" });

jest.mock("next/navigation", () => ({ useRouter: jest.fn() }));
jest.mock("@/shared/client/session", () => ({ useSession: jest.fn() }));
jest.mock("../actions/feed", () => ({
  listStoryFeedAction: jest.fn(),
  listMyStoriesAction: jest.fn(),
}));
jest.mock("../actions/delete", () => ({ deleteStoryAction: jest.fn() }));

const push = jest.fn();

function makeStory(id: string, userId: string, caption: string | null = null): Story {
  return {
    id,
    userId,
    caption,
    mediaKey: null,
    expiresAt: "2026-12-01T00:00:00.000Z",
    createdAt: "2026-11-30T00:00:00.000Z",
  };
}

const myStory = makeStory("story-me", "me", "Mine");

const aliceGroup: StoryFeedGroup = {
  owner: { id: "alice", username: "alice", displayName: "Alice", avatarUrl: null },
  stories: [makeStory("story-alice", "alice", "Hello")],
};

const bobGroup: StoryFeedGroup = {
  owner: { id: "bob", username: "bob", displayName: null, avatarUrl: null },
  stories: [makeStory("story-bob", "bob")],
};

const myGroup: StoryFeedGroup = {
  owner: { id: "me", username: "me", displayName: null, avatarUrl: null },
  stories: [myStory],
};

beforeEach(() => {
  jest.clearAllMocks();
  (useRouter as jest.Mock).mockReturnValue({ push });
  (useSession as jest.Mock).mockReturnValue({ id: "me" });
  (listMyStoriesAction as jest.Mock).mockResolvedValue({ ok: true, data: [] });
});

describe("StoriesFeedPage", () => {
  it("shows a loading state while the feed is pending", () => {
    (listStoryFeedAction as jest.Mock).mockReturnValue(new Promise(() => undefined));

    render(<StoriesFeedPage />);

    expect(screen.getByRole("status")).toHaveTextContent(/loading stories/i);
  });

  it("shows the empty state and create entry point when there are no stories", async () => {
    (listStoryFeedAction as jest.Mock).mockResolvedValue({ ok: true, data: [] });

    render(<StoriesFeedPage />);

    expect(await screen.findByTestId("story-empty")).toBeInTheDocument();
    expect(screen.getByTestId("story-create")).toBeInTheDocument();
  });

  it("shows the feed error and retries the request", async () => {
    (listStoryFeedAction as jest.Mock)
      .mockResolvedValueOnce({
        ok: false,
        error: { code: "INTERNAL", message: "Feed unavailable" },
      })
      .mockResolvedValueOnce({ ok: true, data: [] });

    render(<StoriesFeedPage />);

    expect(await screen.findByRole("alert")).toHaveTextContent("Feed unavailable");

    await userEvent.click(screen.getByRole("button", { name: /retry/i }));

    expect(await screen.findByTestId("story-empty")).toBeInTheDocument();
    expect(listStoryFeedAction).toHaveBeenCalledTimes(2);
  });

  it("surfaces an own-stories failure without hiding the feed", async () => {
    (listStoryFeedAction as jest.Mock).mockResolvedValue({ ok: true, data: [aliceGroup] });
    (listMyStoriesAction as jest.Mock).mockResolvedValue({
      ok: false,
      error: { code: "INTERNAL", message: "Your stories unavailable" },
    });

    render(<StoriesFeedPage />);

    expect(await screen.findByRole("alert")).toHaveTextContent("Your stories unavailable");
    expect(await screen.findByTestId("story-feed")).toBeInTheDocument();
    expect(screen.getByTestId("story-create")).toBeInTheDocument();
  });

  it("shows an error when the feed request rejects instead of returning a result", async () => {
    (listStoryFeedAction as jest.Mock).mockRejectedValue(new Error("network down"));

    render(<StoriesFeedPage />);

    expect(await screen.findByRole("alert")).toHaveTextContent(/could not load stories/i);
  });

  it("renders a ring per owner and opens the owner viewer route", async () => {
    (listStoryFeedAction as jest.Mock).mockResolvedValue({
      ok: true,
      data: [aliceGroup, bobGroup],
    });

    render(<StoriesFeedPage />);

    expect(await screen.findByTestId("story-feed")).toBeInTheDocument();
    expect(screen.getAllByTestId("story-ring")).toHaveLength(2);
    expect(screen.getByText("Alice")).toBeInTheDocument();
    expect(screen.getByText("bob")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: /alice/i }));

    expect(push).toHaveBeenCalledWith("/stories/view?ownerId=alice");
  });

  it("shows own active stories without duplicating them in the ring list", async () => {
    (listStoryFeedAction as jest.Mock).mockResolvedValue({
      ok: true,
      data: [myGroup, aliceGroup],
    });
    (listMyStoriesAction as jest.Mock).mockResolvedValue({ ok: true, data: [myStory] });

    render(<StoriesFeedPage />);

    expect(await screen.findByTestId("story-view")).toBeInTheDocument();
    expect(screen.getAllByTestId("story-ring")).toHaveLength(1);

    await userEvent.click(screen.getByTestId("story-view"));

    expect(push).toHaveBeenCalledWith("/stories/view?ownerId=me");
  });

  it("filters the viewer ring and keeps create when own stories fail", async () => {
    (listStoryFeedAction as jest.Mock).mockResolvedValue({
      ok: true,
      data: [myGroup, aliceGroup],
    });
    (listMyStoriesAction as jest.Mock).mockResolvedValue({
      ok: false,
      error: { code: "INTERNAL", message: "Own stories unavailable" },
    });

    render(<StoriesFeedPage />);

    expect(await screen.findByTestId("story-feed")).toBeInTheDocument();
    expect(screen.getAllByTestId("story-ring")).toHaveLength(1);
    expect(screen.queryByTestId("story-view")).not.toBeInTheDocument();
    expect(screen.getByTestId("story-create")).toBeInTheDocument();
  });

  it("opens the create route from the own-story entry point", async () => {
    (listStoryFeedAction as jest.Mock).mockResolvedValue({ ok: true, data: [] });

    render(<StoriesFeedPage />);

    await userEvent.click(await screen.findByTestId("story-create"));

    expect(push).toHaveBeenCalledWith("/stories/create");
  });
});
