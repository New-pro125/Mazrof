import { configure, render, screen } from "@testing-library/react";

import CreateStoryPage from "@/app/stories/create/page";

configure({ testIdAttribute: "data-test" });

jest.mock("next/navigation", () => ({ useRouter: jest.fn() }));
jest.mock("@/features/stories/actions/create", () => ({
  createStoryAction: jest.fn(),
  createMediaStoryAction: jest.fn(),
}));
jest.mock("@/features/stories/actions/feed", () => ({
  listStoryFeedAction: jest.fn(),
  listMyStoriesAction: jest.fn(),
}));
jest.mock("@/features/stories/actions/delete", () => ({ deleteStoryAction: jest.fn() }));

describe("create story route", () => {
  it("renders the unified create story form", () => {
    render(<CreateStoryPage />);

    expect(screen.getByRole("heading", { name: /create a story/i })).toBeInTheDocument();
    expect(screen.getByLabelText(/caption/i)).toBeInTheDocument();
    expect(screen.getByTestId("story-media-input")).toBeInTheDocument();
    expect(screen.getByTestId("story-submit")).toBeInTheDocument();
  });
});
