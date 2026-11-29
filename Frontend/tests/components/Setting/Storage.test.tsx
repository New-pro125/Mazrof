import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import type { StoragePreferences } from "@/features/settings/domain/settings";
import { StorageSettings } from "@/features/settings/ui/components/storage-settings";

const storage: StoragePreferences = { autoDownloadSizeLimit: 50, maxLimitFileSize: 50 };

describe("StorageSettings", () => {
  it("renders labeled range inputs bounded between 1 and 500", () => {
    render(<StorageSettings storage={storage} onSave={jest.fn()} />);

    const download = screen.getByLabelText("Max Media Size Auto Download");
    const upload = screen.getByLabelText("Max Media Size Upload");

    expect(download).toHaveAttribute("type", "range");
    expect(download).toHaveAttribute("min", "1");
    expect(download).toHaveAttribute("max", "500");
    expect(upload).toHaveAttribute("type", "range");
    expect(upload).toHaveAttribute("min", "1");
    expect(upload).toHaveAttribute("max", "500");
  });

  it("saves only the preference that changed", async () => {
    const onSave = jest.fn();
    render(<StorageSettings storage={storage} onSave={onSave} />);

    fireEvent.change(screen.getByLabelText("Max Media Size Auto Download"), {
      target: { value: "120" },
    });
    await userEvent.click(screen.getByRole("button", { name: /save/i }));

    expect(onSave).toHaveBeenCalledWith({ autoDownloadSizeLimit: 120 });
  });

  it("keeps unsaved values when the container reports a failed save", async () => {
    const onSave = jest.fn();
    const view = render(<StorageSettings storage={storage} onSave={onSave} status="error" />);

    const download = screen.getByLabelText("Max Media Size Auto Download");
    fireEvent.change(download, { target: { value: "120" } });
    await userEvent.click(screen.getByRole("button", { name: /save/i }));

    expect(onSave).toHaveBeenCalledWith({ autoDownloadSizeLimit: 120 });
    expect(screen.getByLabelText("Max Media Size Auto Download")).toHaveValue("120");

    view.rerender(
      <StorageSettings
        storage={{ ...storage, autoDownloadSizeLimit: 120 }}
        onSave={onSave}
        status="saved"
      />,
    );
    expect(screen.getByLabelText("Max Media Size Auto Download")).toHaveValue("120");
  });

  it("shows the submit state supplied by the container", () => {
    const view = render(<StorageSettings storage={storage} onSave={jest.fn()} status="saving" />);

    expect(screen.getByRole("status")).toHaveTextContent("Saving");

    view.rerender(<StorageSettings storage={storage} onSave={jest.fn()} status="saved" />);
    expect(screen.getByRole("status")).toHaveTextContent("Saved");
  });
});
