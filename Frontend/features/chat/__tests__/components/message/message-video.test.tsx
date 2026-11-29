import { render, fireEvent, screen, waitFor } from "@testing-library/react";
import ReactPlayer from "react-player";

import { MessageVideo } from "@/features/chat";

// Mock ReactPlayer to avoid dynamic import issues
// eslint-disable-next-line react/display-name
jest.mock("react-player", () => (props: { url: string }) => (
  <div data-testid="mock-react-player">{`Playing ${props.url}`}</div>
));

const videos = ["video1.mp4", "video2.mp4", "video3.mp4", "video4.mp4", "video5.mp4"];

describe("MessageVideo Component", () => {
  test("renders video thumbnails and overlays", () => {
    render(<MessageVideo videoUrl={videos} VideoPlayer={ReactPlayer} />);

    expect(screen.getByAltText("video 1")).toBeInTheDocument();
    expect(screen.getByAltText("video 4")).toBeInTheDocument();

    const overlay = screen.getByText("+1");
    expect(overlay).toBeInTheDocument();
  });

  test("opens and closes dialog with selected video", async () => {
    render(<MessageVideo videoUrl={videos} VideoPlayer={ReactPlayer} />);

    const videoThumbnail = screen.getByAltText("video 1");
    fireEvent.click(videoThumbnail);

    expect(screen.getByTestId("mock-react-player")).toHaveTextContent("Playing video1.mp4");

    const closeButton = screen.getByRole("button", { name: "Close" });
    fireEvent.click(closeButton);
    await waitFor(() => {
      expect(screen.queryByTestId("mock-react-player")).not.toBeInTheDocument();
    });
  });

  test("disables Previous button on the first video and Next button on the last video", () => {
    render(<MessageVideo videoUrl={videos} VideoPlayer={ReactPlayer} />);

    fireEvent.click(screen.getByAltText("video 1"));
    const prevButton = screen.getByRole("button", { name: "Previous Video" });
    const nextButton = screen.getByRole("button", { name: "Next Video" });

    expect(prevButton).toBeDisabled();

    fireEvent.click(nextButton);
    fireEvent.click(nextButton);
    fireEvent.click(nextButton);
    fireEvent.click(nextButton);

    expect(nextButton).toBeDisabled();
  });
});
