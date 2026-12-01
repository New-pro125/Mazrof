import { configure, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useRouter } from "next/navigation";

import { createMediaStoryAction, createStoryAction } from "../actions/create";
import { STORY_MEDIA_MAX_BYTES } from "../contract/inputs";
import type { Story } from "../domain/stories";
import { CreateStoryPage } from "../ui/containers/create-story-page";

jest.mock("next/navigation", () => ({ useRouter: jest.fn() }));
jest.mock("../actions/create", () => ({
  createStoryAction: jest.fn(),
  createMediaStoryAction: jest.fn(),
}));

configure({ testIdAttribute: "data-test" });

const push = jest.fn();

const story: Story = {
  id: "story-1",
  userId: "me",
  caption: "Hello",
  mediaKey: null,
  expiresAt: "2026-12-01T00:00:00.000Z",
  createdAt: "2026-11-30T00:00:00.000Z",
};

function mediaFile(name: string, type: string, size = 5): File {
  const file = new File([new Uint8Array(size)], name, { type });
  return file;
}

function selectFile(file: File) {
  fireEvent.change(screen.getByTestId("story-media-input"), { target: { files: [file] } });
}

beforeEach(() => {
  jest.clearAllMocks();
  (useRouter as jest.Mock).mockReturnValue({ push });
});

describe("CreateStoryPage", () => {
  it("posts a text-only story and returns to the feed", async () => {
    (createStoryAction as jest.Mock).mockResolvedValue({ ok: true, data: story });

    render(<CreateStoryPage />);

    await userEvent.type(screen.getByTestId("story-caption"), "Hello world");
    await userEvent.click(screen.getByTestId("story-submit"));

    await waitFor(() => {
      expect(createStoryAction).toHaveBeenCalledWith({ caption: "Hello world" });
    });
    expect(createMediaStoryAction).not.toHaveBeenCalled();
    expect(push).toHaveBeenCalledWith("/stories");
  });

  it("requires a caption or media before submitting", async () => {
    render(<CreateStoryPage />);

    await userEvent.click(screen.getByTestId("story-submit"));

    expect(await screen.findByRole("alert")).toHaveTextContent(/caption|photo or video/i);
    expect(createStoryAction).not.toHaveBeenCalled();
    expect(createMediaStoryAction).not.toHaveBeenCalled();
  });

  it("uploads an image with an optional caption and a fresh client id", async () => {
    (createMediaStoryAction as jest.Mock).mockResolvedValue({ ok: true, data: story });
    const file = mediaFile("photo.png", "image/png");

    render(<CreateStoryPage />);

    selectFile(file);
    await userEvent.type(screen.getByTestId("story-caption"), "Sunset");
    await userEvent.click(screen.getByTestId("story-submit"));

    await waitFor(() => {
      expect(createMediaStoryAction).toHaveBeenCalledWith(
        expect.objectContaining({ file, caption: "Sunset", clientId: expect.any(String) }),
      );
    });
    expect(createStoryAction).not.toHaveBeenCalled();
    expect(push).toHaveBeenCalledWith("/stories");
  });

  it("accepts a video without a caption", async () => {
    (createMediaStoryAction as jest.Mock).mockResolvedValue({ ok: true, data: story });
    const file = mediaFile("clip.mp4", "video/mp4");

    render(<CreateStoryPage />);

    selectFile(file);
    await userEvent.click(screen.getByTestId("story-submit"));

    await waitFor(() => {
      expect(createMediaStoryAction).toHaveBeenCalledWith(
        expect.objectContaining({ file, caption: null }),
      );
    });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("rejects unsupported file types before submitting", async () => {
    render(<CreateStoryPage />);

    selectFile(mediaFile("document.pdf", "application/pdf"));

    expect(await screen.findByRole("alert")).toHaveTextContent(/image or video/i);
    await userEvent.click(screen.getByTestId("story-submit"));

    expect(createMediaStoryAction).not.toHaveBeenCalled();
    expect(createStoryAction).not.toHaveBeenCalled();
  });

  it("rejects oversized files before submitting", async () => {
    render(<CreateStoryPage />);
    const file = mediaFile("huge.png", "image/png");
    Object.defineProperty(file, "size", { value: STORY_MEDIA_MAX_BYTES + 1 });

    selectFile(file);

    expect(await screen.findByRole("alert")).toHaveTextContent(/50 MB|size/i);
    await userEvent.click(screen.getByTestId("story-submit"));

    expect(createMediaStoryAction).not.toHaveBeenCalled();
  });

  it("prevents double submit while a story is posting", async () => {
    let resolve!: (value: { ok: true; data: Story }) => void;
    (createStoryAction as jest.Mock).mockReturnValue(
      new Promise((done) => {
        resolve = done;
      }),
    );

    render(<CreateStoryPage />);

    await userEvent.type(screen.getByTestId("story-caption"), "Only once");
    const submit = screen.getByTestId("story-submit");
    fireEvent.click(submit);
    fireEvent.click(submit);

    expect(createStoryAction).toHaveBeenCalledTimes(1);
    expect(submit).toBeDisabled();
    expect(screen.getByTestId("create-progress")).toHaveTextContent(/posting/i);

    resolve({ ok: true, data: story });

    await waitFor(() => expect(push).toHaveBeenCalledWith("/stories"));
  });

  it("shows the upload progress state for media submits", async () => {
    let resolve!: (value: { ok: true; data: Story }) => void;
    (createMediaStoryAction as jest.Mock).mockReturnValue(
      new Promise((done) => {
        resolve = done;
      }),
    );

    render(<CreateStoryPage />);

    selectFile(mediaFile("photo.png", "image/png"));
    fireEvent.click(screen.getByTestId("story-submit"));

    expect(screen.getByTestId("create-progress")).toHaveTextContent(/uploading/i);

    resolve({ ok: true, data: story });
    await waitFor(() => expect(push).toHaveBeenCalledWith("/stories"));
  });

  it("shows an action error and retries with a new client id", async () => {
    (createMediaStoryAction as jest.Mock)
      .mockResolvedValueOnce({
        ok: false,
        error: { code: "HTTP_ERROR", message: "Upload failed" },
      })
      .mockResolvedValueOnce({ ok: true, data: story });

    render(<CreateStoryPage />);

    selectFile(mediaFile("photo.png", "image/png"));
    await userEvent.click(screen.getByTestId("story-submit"));

    expect(await screen.findByRole("alert")).toHaveTextContent("Upload failed");
    expect(createMediaStoryAction).toHaveBeenCalledTimes(1);

    await userEvent.click(screen.getByTestId("story-submit"));

    await waitFor(() => expect(createMediaStoryAction).toHaveBeenCalledTimes(2));
    const first = (createMediaStoryAction as jest.Mock).mock.calls[0][0].clientId;
    const second = (createMediaStoryAction as jest.Mock).mock.calls[1][0].clientId;
    expect(typeof first).toBe("string");
    expect(typeof second).toBe("string");
    expect(second).not.toBe(first);
    expect(push).toHaveBeenCalledWith("/stories");
  });

  it("surfaces a rejected action as a retryable error", async () => {
    (createStoryAction as jest.Mock).mockRejectedValue(new Error("network down"));

    render(<CreateStoryPage />);

    await userEvent.type(screen.getByTestId("story-caption"), "Hello");
    await userEvent.click(screen.getByTestId("story-submit"));

    expect(await screen.findByRole("alert")).toHaveTextContent(/could not post/i);
    expect(screen.getByTestId("story-submit")).toBeEnabled();
  });
});
