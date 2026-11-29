import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { AvatarPicker } from "@/features/settings/ui/components/avatar-picker";
import { EmailChangeForm } from "@/features/settings/ui/components/email-change-form";

const viewer = {
  id: "u1",
  email: "user@example.com",
  displayName: "User",
  username: null,
  bio: null,
  phone: null,
  avatarKey: "media/u1/m1.png",
  avatarUrl: "https://cdn.example/avatar.png",
  avatarUrlExpiresAt: "2026-01-01T01:00:00.000Z",
  pendingEmail: null,
  emailVerifiedAt: null,
};

describe("avatar picker", () => {
  it("shows the signed avatar URL and exposes upload/clear controls", () => {
    render(
      <AvatarPicker
        viewer={viewer}
        onUpload={async () => undefined}
        onClear={async () => undefined}
      />,
    );
    expect(screen.getByAltText("Profile avatar")).toHaveAttribute("src", viewer.avatarUrl);
    expect(screen.getByLabelText("Upload avatar")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /remove avatar/i })).toBeInTheDocument();
  });
});

describe("email change form", () => {
  it("submits a new email before a code is pending", async () => {
    const onSubmit = jest.fn();
    const onVerify = jest.fn();

    render(<EmailChangeForm pendingEmail={null} onSubmit={onSubmit} onVerify={onVerify} />);

    await userEvent.type(screen.getByLabelText("New email"), "new@example.com");
    await userEvent.click(screen.getByRole("button", { name: /send code/i }));

    expect(onSubmit).toHaveBeenCalledWith("new@example.com");
    expect(screen.getByRole("button", { name: /verify code/i })).toBeDisabled();
  });

  it("collects a six-digit code once an email is pending", async () => {
    const onVerify = jest.fn();

    render(
      <EmailChangeForm pendingEmail="new@example.com" onSubmit={jest.fn()} onVerify={onVerify} />,
    );

    await userEvent.type(screen.getByLabelText("Verification code"), "123456");
    await userEvent.click(screen.getByRole("button", { name: /verify code/i }));

    expect(onVerify).toHaveBeenCalledWith("123456");
    expect(screen.getByRole("button", { name: /send code/i })).toBeDisabled();
  });
});
