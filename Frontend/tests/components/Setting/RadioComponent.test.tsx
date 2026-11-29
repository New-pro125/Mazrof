import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import type { PrivacySettings } from "@/features/settings/domain/settings";
import { PrivacyOptions } from "@/features/settings/ui/components/privacy-options";

const privacy: PrivacySettings = {
  profilePhotoVisibility: "everyone",
  lastSeenVisibility: "everyone",
  storiesVisibility: "everyone",
  readReceiptsEnabled: true,
};

describe("PrivacyOptions", () => {
  it("offers exactly everyone and nobody for each visibility setting", () => {
    render(<PrivacyOptions privacy={privacy} onUpdate={jest.fn()} />);

    expect(screen.getAllByLabelText("Everyone")).toHaveLength(3);
    expect(screen.getAllByLabelText("Nobody")).toHaveLength(3);
    expect(screen.getAllByRole("radio")).toHaveLength(6);
    expect(screen.queryByText(/contacts/i)).not.toBeInTheDocument();
    expect(screen.getByLabelText("Read receipts")).toBeChecked();
  });

  it("sends only the changed visibility preference", async () => {
    const onUpdate = jest.fn();
    render(<PrivacyOptions privacy={privacy} onUpdate={onUpdate} />);

    await userEvent.click(screen.getAllByLabelText("Nobody")[2]);

    expect(onUpdate).toHaveBeenCalledWith({ storiesVisibility: "nobody" });
  });

  it("sends read receipts as a boolean partial update", async () => {
    const onUpdate = jest.fn();
    render(<PrivacyOptions privacy={privacy} onUpdate={onUpdate} />);

    await userEvent.click(screen.getByLabelText("Read receipts"));

    expect(onUpdate).toHaveBeenCalledWith({ readReceiptsEnabled: false });
  });

  it("shows the submit state supplied by the container", () => {
    const view = render(<PrivacyOptions privacy={privacy} onUpdate={jest.fn()} status="saving" />);

    expect(screen.getByRole("status")).toHaveTextContent("Saving");

    view.rerender(<PrivacyOptions privacy={privacy} onUpdate={jest.fn()} status="error" />);
    expect(screen.getByRole("status")).toHaveTextContent("Could not save");
  });
});
