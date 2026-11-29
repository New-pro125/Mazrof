import { render, fireEvent, screen, waitFor } from "@testing-library/react";

import { MessageImage } from "@/features/chat";

const images = ["/image1.jpg", "/image2.jpg", "/image3.jpg", "/image4.jpg", "/image5.jpg"];

describe("MessageImage Component", () => {
  test("renders image thumbnails and overlays", () => {
    render(<MessageImage imageUrl={images} />);

    expect(screen.getByAltText("photo 0")).toBeInTheDocument();
    expect(screen.getByAltText("photo 3")).toBeInTheDocument();

    const overlay = screen.getByText("+1");
    expect(overlay).toBeInTheDocument();
  });

  test("opens and closes dialog with selected image", async () => {
    render(<MessageImage imageUrl={images} />);

    const imageThumbnail = screen.getByAltText("photo 0");
    fireEvent.click(imageThumbnail);

    expect(screen.getByAltText("Preview Image 1")).toBeInTheDocument();

    const closeButton = screen.getByRole("button", { name: /close/i });
    fireEvent.click(closeButton);

    await waitFor(() => {
      expect(screen.queryByAltText("Preview Image 1")).not.toBeInTheDocument();
    });
  });

  test("navigates through images using Previous and Next buttons", () => {
    render(<MessageImage imageUrl={images} />);

    fireEvent.click(screen.getByAltText("photo 0"));

    const prevButton = screen.getByRole("button", { name: "Previous Image" });
    const nextButton = screen.getByRole("button", { name: "Next Image" });

    expect(prevButton).toBeDisabled();

    fireEvent.click(nextButton);
    expect(screen.getByAltText("Preview Image 2")).toBeInTheDocument();

    fireEvent.click(nextButton);
    expect(screen.getByAltText("Preview Image 3")).toBeInTheDocument();

    fireEvent.click(nextButton);
    expect(screen.getByAltText("Preview Image 4")).toBeInTheDocument();

    fireEvent.click(nextButton);
    expect(screen.getByAltText("Preview Image 5")).toBeInTheDocument();

    expect(nextButton).toBeDisabled();

    fireEvent.click(prevButton);
    expect(screen.getByAltText("Preview Image 4")).toBeInTheDocument();
  });

  test("handles fewer than 4 images correctly", () => {
    render(<MessageImage imageUrl={["/image1.jpg", "/image2.jpg"]} />);

    expect(screen.getByAltText("photo 0")).toBeInTheDocument();
    expect(screen.getByAltText("photo 1")).toBeInTheDocument();

    const overlay = screen.queryByText("+1");
    expect(overlay).not.toBeInTheDocument();
  });

  test("does not allow navigation past the last image", async () => {
    render(<MessageImage imageUrl={images} />);

    fireEvent.click(screen.getByAltText("photo 0"));
    const nextButton = screen.getByRole("button", { name: "Next Image" });

    fireEvent.click(nextButton);
    fireEvent.click(nextButton);
    fireEvent.click(nextButton);
    fireEvent.click(nextButton);
    fireEvent.click(nextButton);

    expect(nextButton).toBeDisabled();
  });

  test("Previous button is disabled on the first image", async () => {
    render(<MessageImage imageUrl={images} />);

    fireEvent.click(screen.getByAltText("photo 0"));
    const prevButton = screen.getByRole("button", { name: "Previous Image" });

    expect(prevButton).toBeDisabled();
  });
});
