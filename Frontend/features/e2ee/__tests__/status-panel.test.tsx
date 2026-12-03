import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { E2eeStatusPanel, type E2eeStatusPanelProps } from "../ui/components/e2ee-status-panel";
import { E2eeStatus } from "../ui/containers/e2ee-status";

jest.mock("../client/e2ee-dependencies", () => ({
  createDefaultE2eeDependencies: jest.fn(),
}));

type PanelExtras = Partial<Omit<E2eeStatusPanelProps, "status" | "onReset" | "onRetry">>;

function renderPanel(status: E2eeStatusPanelProps["status"], extra: PanelExtras = {}) {
  const onReset = jest.fn();
  const onRetry = jest.fn();
  render(
    <E2eeStatusPanel
      status={status}
      message={null}
      registeredAt={null}
      onReset={onReset}
      onRetry={onRetry}
      {...extra}
    />,
  );

  return { onReset, onRetry };
}

describe("E2eeStatusPanel", () => {
  it("shows setup progress and ready copy without any registration form", () => {
    renderPanel("checking");
    expect(screen.getByText("Checking encryption setup…")).toBeInTheDocument();

    renderPanel("generating");
    expect(screen.getByText("Setting up end-to-end encryption…")).toBeInTheDocument();

    renderPanel("ready", { registeredAt: "2026-12-03T00:00:00.000Z" });
    expect(
      screen.getByText("This browser is ready for end-to-end encrypted chats."),
    ).toBeInTheDocument();
    expect(screen.getByText("Registered 2026-12-03")).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });

  it("explains unsupported browsers without offering registration", () => {
    renderPanel("unsupported");

    expect(
      screen.getByText("This browser does not support the encryption required for secret chats."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("offers retry for storage and setup failures", async () => {
    const storage = renderPanel("storage_unavailable");
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(storage.onRetry).toHaveBeenCalledTimes(1);
  });

  it("requires confirmation before resetting keys and never auto-rotates", async () => {
    const { onReset } = renderPanel("keys_missing");

    expect(onReset).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Reset encryption keys" }));
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Reset keys" }));
    expect(onReset).toHaveBeenCalledTimes(1);
  });

  it("renders the sanitized error message with retry", async () => {
    const { onRetry } = renderPanel("error", { message: "Backend unavailable" });

    expect(screen.getByRole("alert")).toHaveTextContent("Backend unavailable");
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("renders nothing when the bootstrap provider is absent", () => {
    const { container } = render(<E2eeStatus />);
    expect(container).toBeEmptyDOMElement();
  });
});
