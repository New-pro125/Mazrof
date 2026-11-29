import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { MessageFile } from "@/features/chat";

const fileProps = {
  documentUrl: "https://example.com/test.pdf",
  size: "1.2 MB",
  name: "test.pdf",
};

describe("MessageFile", () => {
  const mockCreateElement = document.createElement.bind(document);
  const mockClick = jest.fn();
  let mockAnchor: { href: string; download: string; click: () => void };

  beforeEach(() => {
    mockAnchor = {
      href: "",
      download: "",
      click: mockClick,
    };

    document.createElement = jest.fn().mockImplementation((tagName) => {
      if (tagName === "a") {
        return mockAnchor;
      }
      return mockCreateElement(tagName);
    });
  });

  afterEach(() => {
    document.createElement = mockCreateElement;
    jest.clearAllMocks();
  });

  it("renders file information correctly", () => {
    render(<MessageFile {...fileProps} />);

    expect(screen.getByText("test.pdf")).toBeInTheDocument();
    expect(screen.getByText("1.2 MB")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /download file/i })).toBeInTheDocument();
    expect(screen.getByText("Download")).toBeInTheDocument();
  });

  it("initiates download when clicked", async () => {
    const user = userEvent.setup();
    render(<MessageFile {...fileProps} />);

    await user.click(screen.getByRole("button", { name: /download file/i }));

    expect(document.createElement).toHaveBeenCalledWith("a");
    expect(mockClick).toHaveBeenCalled();
    expect(mockAnchor.href).toBe("https://example.com/test.pdf");
    expect(mockAnchor.download).toBe("test.pdf");
  });

  it("does not render when documentUrl is not provided", () => {
    render(<MessageFile size="1.2 MB" name="test.pdf" />);

    expect(screen.queryByText("test.pdf")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /download file/i })).not.toBeInTheDocument();
  });

  it("uses 'file' as default download name when name is not provided", async () => {
    const user = userEvent.setup();
    render(<MessageFile documentUrl="https://example.com/test.pdf" size="1.2 MB" />);

    await user.click(screen.getByRole("button", { name: /download file/i }));

    expect(mockAnchor.download).toBe("file");
  });

  it("displays file extension correctly", () => {
    render(<MessageFile {...fileProps} />);

    expect(screen.getByText("test")).toBeInTheDocument();
  });

  it("has correct accessibility attributes", () => {
    render(<MessageFile {...fileProps} />);

    const fileButton = screen.getByRole("button", { name: /download file/i });
    expect(fileButton).toHaveAttribute("role", "button");
    expect(fileButton).toHaveAttribute("aria-label", "Download file");
  });
});
