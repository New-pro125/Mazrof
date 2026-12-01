import { configure, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useRouter } from "next/navigation";

import { useSession } from "@/shared/client/session";

import { deleteStoryAction } from "../actions/delete";
import { listMyStoriesAction, listStoryFeedAction } from "../actions/feed";
import type { Story } from "../domain/stories";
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

function makeStory(id: string, caption: string | null): Story {
  return {
    id,
    userId: "me",
    caption,
    mediaKey: null,
    expiresAt: "2026-12-01T00:00:00.000Z",
    createdAt: "2026-11-30T00:00:00.000Z",
  };
}

const myStory = makeStory("mine-1", "Mine");

beforeEach(() => {
  jest.clearAllMocks();
  (useRouter as jest.Mock).mockReturnValue({ push });
  (useSession as jest.Mock).mockReturnValue({ id: "me" });
  (listStoryFeedAction as jest.Mock).mockResolvedValue({ ok: true, data: [] });
  (listMyStoriesAction as jest.Mock).mockResolvedValue({ ok: true, data: [myStory] });
  (deleteStoryAction as jest.Mock).mockResolvedValue({ ok: true, data: null });
});

async function openPanel() {
  render(<StoriesFeedPage />);
  await userEvent.click(await screen.findByTestId("story-manage"));
  expect(await screen.findByTestId("my-stories-list")).toBeInTheDocument();
}

describe("my stories management", () => {
  it("opens the own-stories panel from the feed card", async () => {
    await openPanel();

    expect(screen.getByText("Mine")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Delete" })).toBeInTheDocument();
  });

  it("requires confirmation and cancels without deleting", async () => {
    await openPanel();

    await userEvent.click(screen.getByRole("button", { name: "Delete" }));

    expect(await screen.findByRole("group", { name: "Confirm delete" })).toHaveTextContent(
      /delete this story/i,
    );

    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));

    expect(deleteStoryAction).not.toHaveBeenCalled();
    expect(screen.getByText("Mine")).toBeInTheDocument();
  });

  it("deletes a confirmed story and refreshes the feed", async () => {
    (listMyStoriesAction as jest.Mock)
      .mockResolvedValueOnce({ ok: true, data: [myStory] })
      .mockResolvedValue({ ok: true, data: [] });

    await openPanel();

    await userEvent.click(screen.getByRole("button", { name: "Delete" }));
    await userEvent.click(screen.getByRole("button", { name: "Delete story" }));

    expect(deleteStoryAction).toHaveBeenCalledWith({ id: "mine-1" });
    await waitFor(() => expect(screen.queryByText("Mine")).not.toBeInTheDocument());
    await waitFor(() => expect(listStoryFeedAction).toHaveBeenCalledTimes(2));
    expect(listMyStoriesAction).toHaveBeenCalledTimes(2);
  });

  it("restores a story and shows the error when deletion fails", async () => {
    (deleteStoryAction as jest.Mock).mockResolvedValue({
      ok: false,
      error: { code: "INTERNAL", message: "Delete failed" },
    });

    await openPanel();

    await userEvent.click(screen.getByRole("button", { name: "Delete" }));
    await userEvent.click(screen.getByRole("button", { name: "Delete story" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Delete failed");
    expect(screen.getByText("Mine")).toBeInTheDocument();
    expect(listMyStoriesAction).toHaveBeenCalledTimes(1);
  });

  it("can retry a failed deletion successfully", async () => {
    (deleteStoryAction as jest.Mock)
      .mockResolvedValueOnce({
        ok: false,
        error: { code: "INTERNAL", message: "Delete failed" },
      })
      .mockResolvedValueOnce({ ok: true, data: null });

    await openPanel();

    await userEvent.click(screen.getByRole("button", { name: "Delete" }));
    await userEvent.click(screen.getByRole("button", { name: "Delete story" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Delete failed");

    await userEvent.click(screen.getByRole("button", { name: "Delete" }));
    await userEvent.click(screen.getByRole("button", { name: "Delete story" }));

    expect(deleteStoryAction).toHaveBeenCalledTimes(2);
    await waitFor(() => expect(listMyStoriesAction).toHaveBeenCalledTimes(2));
  });

  it("refreshes own stories on demand", async () => {
    await openPanel();

    await userEvent.click(screen.getByRole("button", { name: "Refresh" }));

    await waitFor(() => expect(listMyStoriesAction).toHaveBeenCalledTimes(2));
    expect(screen.getByText("Mine")).toBeInTheDocument();
  });
});
