import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { ProfileForm } from "@/features/settings/ui/components/profile-form";

describe("ProfileForm", () => {
  it("submits the screen name as displayName without email or photo inputs", async () => {
    const onSave = jest.fn();
    render(<ProfileForm displayName="User" username="" bio="" phone="" onSave={onSave} />);

    expect(screen.queryByLabelText(/email/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/photo/i)).not.toBeInTheDocument();

    const input = screen.getByLabelText("Screen name");
    await userEvent.clear(input);
    await userEvent.type(input, "Updated");
    await userEvent.click(screen.getByRole("button", { name: /save/i }));

    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ displayName: "Updated" }));
  });

  it("sends blank optional fields as null so they can be cleared", async () => {
    const onSave = jest.fn();
    render(
      <ProfileForm
        displayName="User"
        username="user_1"
        bio="Hello"
        phone="+12025550123"
        onSave={onSave}
      />,
    );

    await userEvent.clear(screen.getByLabelText("Username"));
    await userEvent.clear(screen.getByLabelText("Bio"));
    await userEvent.clear(screen.getByLabelText("Phone"));
    await userEvent.click(screen.getByRole("button", { name: /save/i }));

    expect(onSave).toHaveBeenCalledWith({
      displayName: "User",
      username: null,
      bio: null,
      phone: null,
    });
  });

  it("keeps the entered values when the container reports a failed save", async () => {
    const onSave = jest.fn();
    const view = render(
      <ProfileForm displayName="User" username="" bio="" phone="" onSave={onSave} status="error" />,
    );

    const input = screen.getByLabelText("Screen name");
    await userEvent.clear(input);
    await userEvent.type(input, "Still here");
    await userEvent.click(screen.getByRole("button", { name: /save/i }));

    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ displayName: "Still here" }));
    expect(screen.getByLabelText("Screen name")).toHaveValue("Still here");

    view.rerender(
      <ProfileForm
        displayName="User"
        username=""
        bio=""
        phone=""
        onSave={onSave}
        status="success"
      />,
    );
    expect(screen.getByLabelText("Screen name")).toHaveValue("Still here");
  });

  it("blocks submission when a required field is empty", async () => {
    const onSave = jest.fn();
    render(<ProfileForm displayName="User" username="" bio="" phone="" onSave={onSave} />);

    await userEvent.clear(screen.getByLabelText("Screen name"));
    await userEvent.click(screen.getByRole("button", { name: /save/i }));

    expect(screen.getByLabelText("Screen name")).toBeRequired();
    expect(screen.getByLabelText("Screen name")).toBeInvalid();
    expect(onSave).not.toHaveBeenCalled();
  });

  it("shows loading, success and error states supplied by the container", () => {
    const onSave = jest.fn();
    const view = render(
      <ProfileForm displayName="User" username="" bio="" phone="" onSave={onSave} />,
    );

    expect(screen.queryByRole("status")).not.toBeInTheDocument();

    view.rerender(
      <ProfileForm
        displayName="User"
        username=""
        bio=""
        phone=""
        onSave={onSave}
        status="saving"
      />,
    );
    expect(screen.getByRole("status")).toHaveTextContent("Saving");

    view.rerender(
      <ProfileForm
        displayName="User"
        username=""
        bio=""
        phone=""
        onSave={onSave}
        status="success"
      />,
    );
    expect(screen.getByRole("status")).toHaveTextContent("Saved");

    view.rerender(
      <ProfileForm displayName="User" username="" bio="" phone="" onSave={onSave} status="error" />,
    );
    expect(screen.getByRole("alert")).toHaveTextContent("Could not save");
  });
});
