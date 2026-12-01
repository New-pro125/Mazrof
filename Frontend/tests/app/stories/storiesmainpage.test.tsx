import { configure, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useRouter } from "next/navigation";

import StoriesMainPage from "@/app/stories/page";
import { listStoryFeedAction, listMyStoriesAction } from "@/features/stories/actions/feed";

configure({ testIdAttribute: "data-test" });

jest.mock("next/navigation", () => ({
  useRouter: jest.fn(),
}));
jest.mock("@/features/stories/actions/feed", () => ({
  listStoryFeedAction: jest.fn(),
  listMyStoriesAction: jest.fn(),
}));
jest.mock("@/features/stories/actions/delete", () => ({ deleteStoryAction: jest.fn() }));
jest.mock("@/features/stories/actions/create", () => ({
  createStoryAction: jest.fn(),
  createMediaStoryAction: jest.fn(),
}));

const pushMock = jest.fn();

beforeEach(() => {
  jest.clearAllMocks();
  (useRouter as jest.Mock).mockReturnValue({ push: pushMock });
  (listStoryFeedAction as jest.Mock).mockResolvedValue({ ok: true, data: [] });
  (listMyStoriesAction as jest.Mock).mockResolvedValue({ ok: true, data: [] });
});

describe("StoriesMainPage", () => {
  it("renders the stories feed with its create entry point", async () => {
    render(<StoriesMainPage />);

    expect(screen.getByRole("heading", { name: "Stories" })).toBeInTheDocument();
    expect(await screen.findByTestId("story-empty")).toBeInTheDocument();
    expect(screen.getByTestId("story-create")).toBeInTheDocument();
  });

  it("navigates to the create story page from the own story entry point", async () => {
    render(<StoriesMainPage />);

    await userEvent.click(await screen.findByTestId("story-create"));

    expect(pushMock).toHaveBeenCalledWith("/stories/create");
  });
});
