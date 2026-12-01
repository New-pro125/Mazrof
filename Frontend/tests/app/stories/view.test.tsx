import { configure, render, screen } from "@testing-library/react";
import { useRouter } from "next/navigation";

import StoriesViewPage from "@/app/stories/view/page";
import { listStoryFeedAction } from "@/features/stories/actions/feed";

jest.mock("next/navigation", () => ({ useRouter: jest.fn() }));
jest.mock("@/features/stories/actions/feed", () => ({ listStoryFeedAction: jest.fn() }));
jest.mock("@/features/stories/actions/media", () => ({ resolveStoryMediaAction: jest.fn() }));
jest.mock("@/features/stories/actions/delete", () => ({ deleteStoryAction: jest.fn() }));
jest.mock("@/features/stories/actions/create", () => ({
  createStoryAction: jest.fn(),
  createMediaStoryAction: jest.fn(),
}));

configure({ testIdAttribute: "data-test" });

const owner = {
  id: "alice",
  username: "alice",
  displayName: "Alice",
  avatarUrl: null,
};

const expiresAt = () => new Date(Date.now() + 60 * 60 * 1000).toISOString();

beforeEach(() => {
  jest.clearAllMocks();
  (useRouter as jest.Mock).mockReturnValue({ push: jest.fn() });
  (listStoryFeedAction as jest.Mock).mockResolvedValue({
    ok: true,
    data: [
      {
        owner,
        stories: [
          {
            id: "story-1",
            userId: "alice",
            caption: "Hello from Alice",
            mediaKey: null,
            expiresAt: expiresAt(),
            createdAt: "2026-11-30T10:00:00.000Z",
          },
        ],
      },
    ],
  });
});

describe("StoriesViewPage route", () => {
  it("reads ownerId from search params and opens that owner's viewer", async () => {
    render(<StoriesViewPage searchParams={{ ownerId: "alice" }} />);

    expect(await screen.findByTestId("story-viewer")).toHaveTextContent("Alice");
    expect(screen.getByText("Hello from Alice")).toBeInTheDocument();
    expect(listStoryFeedAction).toHaveBeenCalledTimes(1);
  });

  it("accepts the first ownerId when the query repeats the parameter", async () => {
    render(<StoriesViewPage searchParams={{ ownerId: ["alice", "bob"] }} />);

    expect(await screen.findByTestId("story-viewer")).toHaveTextContent("Alice");
  });

  it("shows the missing-owner prompt when the route has no ownerId", () => {
    render(<StoriesViewPage searchParams={{}} />);

    expect(screen.getByTestId("story-viewer-missing-owner")).toBeInTheDocument();
    expect(listStoryFeedAction).not.toHaveBeenCalled();
  });
});
