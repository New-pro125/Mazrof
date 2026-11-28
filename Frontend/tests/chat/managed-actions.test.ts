import {
  createGroupAction,
  joinByInviteAction,
  setChatMuteAction,
} from "@/features/chat/actions/managed-chats";
import { postCreateGroup, postJoinInvite, patchMute } from "@/features/chat/server/managed-chats";
import { AppError } from "@/shared/lib/errors";

jest.mock("server-only", () => ({}), { virtual: true });
jest.mock("@/features/chat/server/managed-chats", () => ({
  postCreateGroup: jest.fn(),
  postJoinInvite: jest.fn(),
  patchMute: jest.fn(),
}));

const ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7b";
const chat = { id: ID, type: "group" as const };

describe("managed chat actions", () => {
  beforeEach(() => jest.clearAllMocks());

  it("validates create-group input and returns the domain chat", async () => {
    (postCreateGroup as jest.Mock).mockResolvedValue(chat);
    const result = await createGroupAction({ title: "Team", members: ["@alice01"] });
    expect(result).toEqual({ ok: true, data: chat });
    expect(postCreateGroup).toHaveBeenCalledWith({ title: "Team", members: ["alice01"] });
  });

  it("returns VALIDATION for numeric member refs without calling the gateway", async () => {
    const result = await createGroupAction({ title: "Team", members: ["12345"] });
    expect(result.ok).toBe(false);
    if ("error" in result) expect(result.error.code).toBe("VALIDATION");
    expect(postCreateGroup).not.toHaveBeenCalled();
  });

  it("maps unauthorized invite failures without token details", async () => {
    (postJoinInvite as jest.Mock).mockRejectedValue(
      new AppError("UNAUTHORIZED", "Login required", 401),
    );
    const result = await joinByInviteAction({ token: "tok" });
    expect(result.ok).toBe(false);
    if ("error" in result) {
      expect(result.error.code).toBe("UNAUTHORIZED");
      expect(JSON.stringify(result)).not.toContain("token");
    }
  });

  it("accepts null mute presets", async () => {
    (patchMute as jest.Mock).mockResolvedValue({ chatId: ID, muted: false, muteExpiresAt: null });
    const result = await setChatMuteAction({ chatId: ID, preset: null });
    expect(result.ok).toBe(true);
    expect(patchMute).toHaveBeenCalledWith(ID, null);
  });
});
