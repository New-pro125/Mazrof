import { requestEmailChangeAction, verifyEmailChangeAction } from "../../actions/email-change";
import { requestEmailChangeCommand, verifyEmailChangeCommand } from "../../server/commands";

jest.mock("@/shared/server/auth", () => ({
  requireSession: jest.fn().mockResolvedValue({ id: "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7c" }),
  getAccessToken: jest.fn().mockReturnValue("token"),
}));

jest.mock("@/features/settings/server/commands", () => ({
  requestEmailChangeCommand: jest.fn().mockResolvedValue("Verification code sent."),
  verifyEmailChangeCommand: jest.fn().mockResolvedValue(undefined),
}));

describe("email-change actions", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("wraps the email in the schema object before requesting a change", async () => {
    const result = await requestEmailChangeAction("new@example.com");

    expect(result).toEqual({ ok: true, data: "Verification code sent." });
    expect(requestEmailChangeCommand).toHaveBeenCalledWith(
      { userId: "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7c", accessToken: "token" },
      "new@example.com",
    );
  });

  it("wraps the code in the schema object before verifying", async () => {
    const result = await verifyEmailChangeAction("123456");

    expect(result).toEqual({ ok: true, data: null });
    expect(verifyEmailChangeCommand).toHaveBeenCalledWith(
      { userId: "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7c", accessToken: "token" },
      "123456",
    );
  });
});
